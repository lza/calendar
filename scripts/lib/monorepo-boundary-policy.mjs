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

function collectExportTargets(value, targets = []) {
  if (typeof value === "string") {
    targets.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectExportTargets(item, targets);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectExportTargets(item, targets);
  }
  return targets;
}

function validatePackageExports(item) {
  const errors = [];
  const exports = item.manifest?.exports;
  if (exports === undefined) return errors;
  let entries;
  if (typeof exports === "string") {
    entries = [[".", exports]];
  } else if (exports && typeof exports === "object" && !Array.isArray(exports)) {
    const keys = Object.keys(exports);
    const hasSubpathKeys = keys.some(key => key.startsWith("."));
    entries = hasSubpathKeys ? Object.entries(exports) : [[".", exports]];
    if (hasSubpathKeys && keys.some(key => !key.startsWith("."))) {
      errors.push("Package " + item.path + " must not mix export subpaths and condition keys at the same level.");
    }
  } else {
    errors.push("Package " + item.path + " has an invalid exports map.");
    return errors;
  }
  for (const [subpath, mapping] of entries) {
    if (!subpath.startsWith(".")) errors.push("Package " + item.path + " has a non-explicit export key " + subpath + ".");
    if (subpath.includes("*")) errors.push("Package " + item.path + " must declare explicit export subpaths; wildcard " + subpath + " is forbidden.");
    const targets = collectExportTargets(mapping);
    if (targets.length === 0) errors.push("Package " + item.path + " export " + subpath + " has no string target.");
    if (subpath === "./browser" || subpath === "./client") {
      if (targets.some(target => /(?:^|\/)(?:server|db|secrets?)(?:\/|\.|$)/i.test(target))) {
        errors.push("Browser/client export " + item.path + subpath + " must not point to server, database, or secret modules.");
      }
    }
    if (subpath === "./server" && targets.some(target => /(?:^|\/)(?:browser|client)(?:\/|\.|$)/i.test(target))) {
      errors.push("Server export " + item.path + subpath + " must not point to browser/client modules.");
    }
  }
  return errors;
}

function hasExportSubpath(exports, subpath) {
  if (typeof exports === "string") return subpath === ".";
  if (!exports || typeof exports !== "object" || Array.isArray(exports)) return false;
  const keys = Object.keys(exports);
  const hasSubpathKeys = keys.some(key => key.startsWith("."));
  return hasSubpathKeys ? Object.hasOwn(exports, subpath) : subpath === ".";
}

function hasExportCondition(value, conditions) {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(item => hasExportCondition(item, conditions));
  return Object.entries(value).some(([key, nested]) =>
    conditions.includes(key) || hasExportCondition(nested, conditions),
  );
}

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
  for (const item of packages) errors.push(...validatePackageExports(item));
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
    for (const target of edges.get(node)) visit(target, [...chain, node]);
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
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) specifiers.push(node.text);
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

function resolveAlias(specifier, aliases = {}) {
  for (const [pattern, targets] of Object.entries(aliases)) {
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

function getExportMapping(exports, subpath) {
  if (typeof exports === "string") return subpath === "." ? exports : null;
  if (!exports || typeof exports !== "object" || Array.isArray(exports)) return null;
  const hasSubpathKeys = Object.keys(exports).some(key => key.startsWith("."));
  if (hasSubpathKeys) return exports[subpath] ?? null;
  return subpath === "." ? exports : null;
}

function collectSelectedExportTargets(mapping, browserEntry) {
  if (typeof mapping === "string") return [mapping];
  if (Array.isArray(mapping)) return mapping.flatMap(item => collectSelectedExportTargets(item, browserEntry));
  if (!mapping || typeof mapping !== "object") return [];
  const preferred = browserEntry
    ? ["browser", "client", "default", "import", "types"]
    : ["node", "server", "default", "import", "types"];
  for (const condition of preferred) {
    if (Object.hasOwn(mapping, condition)) return collectSelectedExportTargets(mapping[condition], browserEntry);
  }
  return [];
}

function resolvePackageExportFile(packageRoot, target, fileMap) {
  if (typeof target !== "string" || !target.startsWith("./")) return null;
  const localTarget = normalize(path.posix.join(packageRoot, target.slice(2)));
  const javascriptSuffix = /\.(?:js|jsx|mjs|cjs)$/.test(localTarget);
  const extensionless = javascriptSuffix ? localTarget.replace(/\.(?:js|jsx|mjs|cjs)$/, "") : localTarget;
  const candidates = [
    localTarget,
    ...SOURCE_EXTENSIONS.map(ext => localTarget + ext),
    ...SOURCE_EXTENSIONS.map(ext => localTarget + "/index" + ext),
    ...(javascriptSuffix ? [...SOURCE_EXTENSIONS.map(ext => extensionless + ext), ...SOURCE_EXTENSIONS.map(ext => extensionless + "/index" + ext)] : []),
  ];
  return candidates.find(candidate => fileMap.has(candidate)) ?? null;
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
      if (packageName && sourceOwner && targetOwner && sourceOwner.path !== targetOwner.path) {
        const sourceDependencies = Object.assign(
          {},
          sourceOwner.manifest?.dependencies,
          sourceOwner.manifest?.devDependencies,
          sourceOwner.manifest?.optionalDependencies,
          sourceOwner.manifest?.peerDependencies,
        );
        if (typeof sourceDependencies[packageName] !== "string" || !sourceDependencies[packageName].startsWith("workspace:")) {
          errors.push("Package " + sourceOwner.path + " imports " + packageName + " without a declared workspace dependency.");
        }
        const targetKind = packageKind(targetOwner.path);
        if (targetKind !== "app" && targetKind !== "root") {
          const subpath = specifier === packageName ? "." : "." + specifier.slice(packageName.length);
          const exports = targetOwner.manifest?.exports;
          if (!hasExportSubpath(exports, subpath)) {
            errors.push("Package " + targetOwner.path + " does not explicitly export imported subpath " + subpath + ".");
          }
          if (isClientEntry(file) && subpath === "." && !hasExportCondition(exports, ["browser", "client"])) {
            errors.push("Browser entry " + file.path + " must import an explicit browser/client export from " + packageName + ".");
          }
          if (isClientEntry(file) && subpath.startsWith("./server")) {
            errors.push("Browser entry must not import server export " + specifier + ": " + file.path + ".");
          }
          if (!isClientEntry(file) && (subpath.startsWith("./browser") || subpath.startsWith("./client"))) {
            errors.push("Server entry must not import browser/client export " + specifier + ": " + file.path + ".");
          }
          const exportMapping = getExportMapping(exports, subpath);
          for (const target of collectSelectedExportTargets(exportMapping, isClientEntry(file))) {
            const exportFile = resolvePackageExportFile(targetOwner.path, target, fileMap);
            if (exportFile) edges.get(file.path).push(exportFile);
          }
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


export function validateAssetOwnershipManifest({ manifest, trackedPaths, workspaceDeclared = false }) {
  const errors = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return ["Asset ownership manifest must be an object."];
  }
  if (!Array.isArray(manifest.entries)) {
    return ["Asset ownership manifest entries must be an array."];
  }
  if (!Array.isArray(trackedPaths)) {
    return ["Tracked repository paths must be an array."];
  }

  const ownerValues = Array.isArray(manifest.ownerValues) ? manifest.ownerValues : [];
  const runtimeValues = Array.isArray(manifest.runtimeValues) ? manifest.runtimeValues : [];
  if (!Array.isArray(manifest.ownerValues) || ownerValues.length === 0) {
    errors.push("Asset ownership manifest must declare owner values.");
  }
  if (!Array.isArray(manifest.runtimeValues) || runtimeValues.length === 0) {
    errors.push("Asset ownership manifest must declare runtime values.");
  }
  const ownerSet = new Set(ownerValues);
  const runtimeSet = new Set(runtimeValues);
  if (ownerSet.size !== ownerValues.length) errors.push("Asset ownership owner values must be unique.");
  if (runtimeSet.size !== runtimeValues.length) errors.push("Asset ownership runtime values must be unique.");

  const normalizedTrackedPaths = trackedPaths.map(value => typeof value === "string" ? normalize(value) : "");
  if (normalizedTrackedPaths.some(value => value === "")) {
    errors.push("Tracked repository paths must be non-empty strings.");
  }
  const trackedSet = new Set(normalizedTrackedPaths.filter(Boolean));
  if (trackedSet.size !== normalizedTrackedPaths.length) {
    errors.push("Tracked repository paths must be unique.");
  }
  if (manifest.source?.trackedBlobCount !== trackedSet.size) {
    errors.push("Asset ownership source trackedBlobCount does not match git ls-files.");
  }

  const summary = manifest.summary;
  const summaryIsRecord = summary !== null && typeof summary === "object" && !Array.isArray(summary);
  if (!summaryIsRecord) {
    errors.push("Asset ownership manifest summary must be an object.");
  } else if (summary.trackedBlobCount !== trackedSet.size) {
    errors.push("Asset ownership summary trackedBlobCount does not match git ls-files.");
  }

  const entryPaths = new Set();
  const reviewPaths = [];
  const ownerCounts = new Map(ownerValues.map(owner => [owner, 0]));
  for (const entry of manifest.entries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push("Asset ownership entries must be objects.");
      continue;
    }
    const file = typeof entry.path === "string" ? normalize(entry.path) : "";
    if (file === "") {
      errors.push("Asset ownership entry path must be a non-empty string.");
    } else if (entryPaths.has(file)) {
      errors.push("Duplicate asset ownership entry path: " + file + ".");
    } else {
      entryPaths.add(file);
    }
    if (!ownerSet.has(entry.owner)) {
      errors.push("Asset ownership entry has an unknown owner: " + String(entry.owner) + ".");
    } else {
      ownerCounts.set(entry.owner, ownerCounts.get(entry.owner) + 1);
    }
    if (!runtimeSet.has(entry.runtime)) {
      errors.push("Asset ownership entry has an unknown runtime: " + String(entry.runtime) + ".");
    }
    if (typeof entry.domain !== "string" || entry.domain.trim() === "") {
      errors.push("Asset ownership entry " + file + " must declare a domain.");
    }
    if (typeof entry.target !== "string" || entry.target.trim() === "") {
      errors.push("Asset ownership entry " + file + " must declare a target.");
    }
    if (typeof entry.shared !== "boolean") {
      errors.push("Asset ownership entry " + file + " must declare shared as a boolean.");
    }
    if (typeof entry.splitRequired !== "boolean") {
      errors.push("Asset ownership entry " + file + " must declare splitRequired as a boolean.");
    }
    if (entry.disposition !== "PROPOSED" && entry.disposition !== "REVIEW_REQUIRED") {
      errors.push("Asset ownership entry " + file + " has an invalid disposition.");
    }
    if (typeof entry.note !== "string" || entry.note.trim() === "") {
      errors.push("Asset ownership entry " + file + " must include an evidence note.");
    }
    if (entry.disposition === "REVIEW_REQUIRED" && file !== "") reviewPaths.push(file);
  }

  for (const file of trackedSet) {
    if (!entryPaths.has(file)) errors.push("Tracked path is missing from asset ownership manifest: " + file + ".");
  }
  for (const file of entryPaths) {
    if (!trackedSet.has(file)) errors.push("Asset ownership manifest contains an untracked path: " + file + ".");
  }

  if (summaryIsRecord) {
    const summaryOwnerCounts = summary.ownerCounts;
    if (!summaryOwnerCounts || typeof summaryOwnerCounts !== "object" || Array.isArray(summaryOwnerCounts)) {
      errors.push("Asset ownership summary ownerCounts must be an object.");
    } else {
      for (const owner of ownerSet) {
        if (summaryOwnerCounts[owner] !== ownerCounts.get(owner)) {
          errors.push("Asset ownership summary count does not match entries for owner " + owner + ".");
        }
      }
      for (const owner of Object.keys(summaryOwnerCounts)) {
        if (!ownerSet.has(owner)) errors.push("Asset ownership summary contains an unknown owner: " + owner + ".");
      }
    }
    if (summary.reviewRequiredCount !== reviewPaths.length) {
      errors.push("Asset ownership summary reviewRequiredCount does not match entries.");
    }
    if (!Array.isArray(summary.reviewRequired)) {
      errors.push("Asset ownership summary reviewRequired must be an array.");
    } else {
      const declaredReviewPaths = summary.reviewRequired.map(item =>
        item && typeof item.path === "string" ? normalize(item.path) : "",
      );
      if (declaredReviewPaths.length !== reviewPaths.length) {
        errors.push("Asset ownership summary reviewRequired paths do not match entries.");
      }
      if (new Set(declaredReviewPaths).size !== declaredReviewPaths.length) {
        errors.push("Asset ownership summary reviewRequired paths must be unique.");
      }
      for (const file of reviewPaths) {
        if (!declaredReviewPaths.includes(file)) errors.push("Asset ownership reviewRequired summary is missing " + file + ".");
      }
      for (const file of declaredReviewPaths) {
        if (!reviewPaths.includes(file)) errors.push("Asset ownership reviewRequired summary contains unexpected path " + file + ".");
      }
    }
  }
  if (workspaceDeclared && reviewPaths.length > 0) {
    errors.push("Workspace creation/source migration is blocked while REVIEW_REQUIRED asset entries remain.");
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
    for (const consumer of reverse.get(current)) {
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


const APPROVED_WORKSPACE_PATHS = [
  "apps/sso",
  "apps/calendar",
  "packages/sso-contracts",
  "packages/sso-sdk",
  "packages/config",
];

export function validateWorkspaceSet(workspacePaths) {
  if (!Array.isArray(workspacePaths)) {
    return ["Workspace package paths must be an array."];
  }
  const normalized = workspacePaths.map(value =>
    typeof value === "string" ? normalize(value) : "",
  );
  const errors = [];
  if (normalized.some(value => value === "")) {
    errors.push("Workspace package paths must be non-empty strings.");
  }
  const actual = new Set(normalized.filter(Boolean));
  if (actual.size !== normalized.length) {
    errors.push("Workspace package paths must be unique.");
  }
  const approved = new Set(APPROVED_WORKSPACE_PATHS);
  for (const expected of APPROVED_WORKSPACE_PATHS) {
    if (!actual.has(expected)) {
      errors.push("Missing approved workspace package: " + expected + ".");
    }
  }
  for (const item of actual) {
    if (!approved.has(item)) {
      errors.push("Unapproved workspace package: " + item + ".");
    }
  }
  return [...new Set(errors)];
}

export { packageKind, resolveAlias, resolveLocalSpecifier, findOwner, isClientEntry, isServerOnlySpecifier, inside };

export { hasExportCondition, hasExportSubpath };

export { getExportMapping, collectSelectedExportTargets, resolvePackageExportFile };
