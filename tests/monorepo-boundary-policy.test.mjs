import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calculateChangeImpact,
  extractModuleSpecifiers,
  globalChangePaths,
  isIgnoredDirectory,
  sourceExtensions,
  validatePackageGraph,
  validateRequiredJobCoverage,
  validateSourceBoundaries,
  validateAssetOwnershipManifest,
  validateWorkspaceSet,
  packageKind,
  resolveAlias,
  resolveLocalSpecifier,
  findOwner,
  isClientEntry,
  isServerOnlySpecifier,
  inside,
  hasExportCondition,
  hasExportSubpath,
  getExportMapping,
  collectSelectedExportTargets,
  resolvePackageExportFile,
} from "../scripts/lib/monorepo-boundary-policy.mjs";

const manifest = (name, extra = {}) => ({ name, version: "1.0.0", ...extra });
const packages = [
  { path: ".", manifest: manifest("root") },
  { path: "apps/sso", manifest: manifest("@app/sso", { dependencies: { "@pkg/sdk": "workspace:*", "@pkg/contracts": "workspace:*" } }) },
  { path: "apps/calendar", manifest: manifest("@app/calendar", { dependencies: { "@pkg/sdk": "workspace:*" } }) },
  { path: "packages/sso-contracts", manifest: manifest("@pkg/contracts") },
  { path: "packages/sso-sdk", manifest: manifest("@pkg/sdk", { dependencies: { "@pkg/contracts": "workspace:*" } }) },
  { path: "packages/config", manifest: manifest("@pkg/config") },
];

test("accepts root-only package graph without requiring a workspace manifest", () => {
  assert.deepEqual(validatePackageGraph([{ path: ".", manifest: manifest("root") }]), []);
});

test("accepts approved app to SDK/contracts and SDK to contracts dependency directions", () => {
  assert.deepEqual(validatePackageGraph(packages), []);
});

test("rejects missing root, empty package set, malformed names, and duplicate names", () => {
  assert.ok(validatePackageGraph([]).some(error => error.includes("At least the root")));
  assert.ok(validatePackageGraph([{ path: "apps/a", manifest: manifest("a") }]).some(error => error.includes("root package")));
  const errors = validatePackageGraph([
    { path: ".", manifest: manifest("root") },
    { path: "apps/a", manifest: { name: "" } },
    { path: "apps/b", manifest: manifest("root") },
  ]);
  assert.ok(errors.some(error => error.includes("non-empty name")));
  assert.ok(errors.some(error => error.includes("Duplicate package name")));
});

test("rejects unknown workspace dependencies, non-string versions, and non-workspace references", () => {
  const errors = validatePackageGraph([
    { path: ".", manifest: manifest("root", { dependencies: { "@missing/x": "workspace:*", "@app/a": "1.0.0", broken: 3 } }) },
    { path: "apps/a", manifest: manifest("@app/a") },
  ]);
  assert.ok(errors.some(error => error.includes("Unknown workspace dependency")));
  assert.ok(errors.some(error => error.includes("must use the workspace")));
  assert.ok(errors.some(error => error.includes("must use a string version")));
});

test("rejects app-to-app, shared-to-app, SDK-to-non-contracts, and contracts dependencies", () => {
  const invalid = [
    { path: ".", manifest: manifest("root") },
    { path: "apps/a", manifest: manifest("@app/a", { dependencies: { "@app/b": "workspace:*" } }) },
    { path: "apps/b", manifest: manifest("@app/b") },
    { path: "packages/sso-contracts", manifest: manifest("@pkg/contracts", { dependencies: { "@app/a": "workspace:*" } }) },
    { path: "packages/sso-sdk", manifest: manifest("@pkg/sdk", { dependencies: { "@pkg/config": "workspace:*" } }) },
    { path: "packages/config", manifest: manifest("@pkg/config") },
  ];
  const errors = validatePackageGraph(invalid);
  assert.ok(errors.some(error => error.includes("App-to-app")));
  assert.ok(errors.some(error => error.includes("Shared package")));
  assert.ok(errors.some(error => error.includes("may depend only on contracts")));
  assert.ok(errors.some(error => error.includes("must remain dependency-free")));
});

test("detects workspace dependency cycles", () => {
  const errors = validatePackageGraph([
    { path: ".", manifest: manifest("root") },
    { path: "apps/a", manifest: manifest("@app/a", { dependencies: { "@app/b": "workspace:*" } }) },
    { path: "apps/b", manifest: manifest("@app/b", { dependencies: { "@app/a": "workspace:*" } }) },
  ]);
  assert.ok(errors.some(error => error.includes("Workspace dependency cycle")));
});

test("extracts import, export, dynamic import and CommonJS specifiers with AST", () => {
  const source = [
    "import x from './x.js';",
    "export { y } from './y.js';",
    "const z = import('./z.js');",
    "const c = require('./c.cjs');",
    "const text = \"import './not-a-real-import'\";",
    "// require('./comment.js')",
  ].join("\n");
  assert.deepEqual(extractModuleSpecifiers(source), ["./x.js", "./y.js", "./z.js", "./c.cjs"]);
});

test("ignores comments and strings and deduplicates repeated specifiers", () => {
  assert.deepEqual(extractModuleSpecifiers("import './a'; import './a'; // import './b'"), ["./a"]);
});

test("accepts root-only source imports and normal root aliases", () => {
  const root = [{ path: ".", manifest: manifest("root") }];
  const files = [
    { path: "app/page.tsx", content: "\"use client\"; import x from '@/components/x';" },
    { path: "components/x.tsx", content: "export default 1;" },
  ];
  assert.deepEqual(validateSourceBoundaries({ files, packages: root }), []);
});

test("rejects cross-app relative imports and shared package imports into app source", () => {
  const files = [
    { path: "apps/sso/src/a.ts", content: "import '../../calendar/src/private.js';" },
    { path: "apps/calendar/src/private.ts", content: "export const x = 1;" },
    { path: "packages/sso-contracts/src/index.ts", content: "import '../../../apps/sso/src/a.js';" },
  ];
  const errors = validateSourceBoundaries({ files, packages });
  assert.ok(errors.some(error => error.includes("Cross-app source import")));
  assert.ok(errors.some(error => error.includes("must not import app source")));
  assert.ok(errors.some(error => error.includes("Cross-package relative/alias import")));
});

test("rejects browser direct and transitive server-only imports", () => {
  const root = [{ path: ".", manifest: manifest("root") }];
  const files = [
    { path: "app/client.tsx", content: "\"use client\"; import './helper.js';" },
    { path: "app/helper.ts", content: "import { db } from '../lib/db/index.js'; export { db };" },
    { path: "lib/db/index.ts", content: "import pg from 'pg'; export const db = pg;" },
    { path: "app/direct.tsx", content: "\"use client\"; import 'node:fs';" },
  ];
  const errors = validateSourceBoundaries({ files, packages: root });
  assert.ok(errors.some(error => error.includes("Browser dependency graph reaches server-only module")));
  assert.ok(errors.some(error => error.includes("Browser entry imports server-only module")));
});

test("resolves package specifiers and tsconfig aliases when checking boundaries", () => {
  const files = [
    { path: "apps/sso/src/index.ts", content: "import x from '@app/calendar/private';" },
    { path: "apps/calendar/src/private.ts", content: "export const x = 1;" },
  ];
  const errors = validateSourceBoundaries({ files, packages, aliases: { "@app/*": ["apps/*/src/index.ts"] } });
  assert.ok(errors.some(error => error.includes("Cross-app source import")));
});

test("calculates root-only and workspace package impact including transitive consumers", () => {
  const rootOnly = calculateChangeImpact({
    changedPaths: ["app/page.tsx"],
    packages: [{ path: ".", manifest: manifest("root") }],
  });
  assert.deepEqual(rootOnly.requiredPackages, ["root"]);
  assert.deepEqual(rootOnly.errors, []);
  const impact = calculateChangeImpact({
    changedPaths: ["packages/sso-contracts/src/types.ts"],
    packages,
  });
  assert.deepEqual(impact.requiredPackages, ["@app/calendar", "@app/sso", "@pkg/contracts", "@pkg/sdk"]);
});

test("global changes select all packages and unknown paths fail closed", () => {
  const global = calculateChangeImpact({ changedPaths: ["pnpm-lock.yaml"], packages });
  assert.deepEqual(global.requiredPackages, packages.map(item => item.manifest.name).sort());
  const unknown = calculateChangeImpact({ changedPaths: ["orphan/file.ts"], packages: packages.filter(item => item.path !== ".") });
  assert.ok(unknown.errors.some(error => error.includes("no package owner")));
  assert.deepEqual(calculateChangeImpact({ changedPaths: [], packages: [] }).errors, ["No package ownership metadata is available."]);
});

test("validates required job coverage and rejects unknown packages, missing owners, and missing jobs", () => {
  const valid = validateRequiredJobCoverage({
    requiredPackages: ["@app/sso", "@pkg/contracts"],
    packages,
    jobOwners: { "@app/sso": ["sso-ci"], "@pkg/contracts": ["shared-ci"] },
    observedJobs: ["sso-ci", "shared-ci"],
  });
  assert.deepEqual(valid.errors, []);
  assert.deepEqual(valid.requiredJobs, ["shared-ci", "sso-ci"]);
  const invalid = validateRequiredJobCoverage({
    requiredPackages: ["@app/missing", "@app/calendar", "@pkg/config"],
    packages,
    jobOwners: { "@app/calendar": ["calendar-ci"] },
    observedJobs: [],
  });
  assert.ok(invalid.errors.some(error => error.includes("Required package is unknown")));
  assert.ok(invalid.errors.some(error => error.includes("no CI job owner")));
  assert.ok(invalid.errors.some(error => error.includes("was not selected")));
});

test("exposes stable scanner defaults", () => {
  assert.equal(isIgnoredDirectory("node_modules"), true);
  assert.equal(isIgnoredDirectory("app"), false);
  assert.ok(sourceExtensions().includes(".tsx"));
  assert.ok(globalChangePaths().includes("pnpm-lock.yaml"));
});


test("covers generic package classification and malformed graph inputs", () => {
  assert.ok(validatePackageGraph(undefined).some(error => error.includes("At least the root")));
  const errors = validatePackageGraph([
    { path: ".", manifest: manifest("root", { dependencies: { "@other/tool": "workspace:*" } }) },
    { path: "tools/other", manifest: manifest("@other/tool") },
    { path: "apps/invalid", manifest: null },
  ]);
  assert.ok(errors.some(error => error.includes("non-empty name")));
});

test("rejects config packages depending on application packages", () => {
  const errors = validatePackageGraph([
    { path: ".", manifest: manifest("root") },
    { path: "apps/sso", manifest: manifest("@app/sso") },
    { path: "packages/config", manifest: manifest("@pkg/config", { dependencies: { "@app/sso": "workspace:*" } }) },
  ]);
  assert.ok(errors.some(error => error.includes("Shared package")));
});

test("covers exact and string-valued tsconfig aliases and unmatched aliases", () => {
  const files = [
    { path: "apps/sso/src/entry.ts", content: "import x from '@calendar';" },
    { path: "apps/calendar/src/private.ts", content: "export const x = 1;" },
  ];
  const errors = validateSourceBoundaries({
    files,
    packages,
    aliases: { "@calendar": "apps/calendar/src/private.ts", "@none/*": ["missing/*"] },
  });
  assert.ok(errors.some(error => error.includes("Cross-app source import")));
});

test("resolves TypeScript files through JavaScript extension imports for transitive browser checks", () => {
  const root = [{ path: ".", manifest: manifest("root") }];
  const files = [
    { path: "app/client.tsx", content: '"use client"; import "./helper.js";' },
    { path: "app/helper.ts", content: "import pg from 'pg'; export { pg };" },
  ];
  const errors = validateSourceBoundaries({ files, packages: root });
  assert.ok(errors.some(error => error.includes("Browser dependency graph reaches server-only module pg")));
});

test("covers browserEntry metadata, server path patterns, and safe browser imports", () => {
  const root = [{ path: ".", manifest: manifest("root") }];
  const files = [
    { path: "app/browser.tsx", content: "import secret from '../server/secrets.js'; import safe from 'react';", browserEntry: true },
    { path: "app/other.jsx", content: "export default 1;" },
  ];
  const errors = validateSourceBoundaries({ files, packages: root });
  assert.ok(errors.some(error => error.includes("Browser entry imports server-only module")));
});

test("rejects bare package-name cross-app imports and handles unowned source files", () => {
  const files = [
    { path: "apps/sso/src/entry.ts", content: "import x from '@app/calendar/private';" },
    { path: "orphan/source.ts", content: "export const y = 1;" },
  ];
  const errors = validateSourceBoundaries({ files, packages });
  assert.ok(errors.some(error => error.includes("Cross-app source import")));
  assert.deepEqual(validateSourceBoundaries({
    files: [{ path: "orphan.ts", content: "export {};" }],
    packages: [{ path: "apps/sso", manifest: manifest("@app/sso") }],
  }), []);
});

test("covers non-literal import forms and JavaScript parser modes", () => {
  assert.deepEqual(extractModuleSpecifiers("export {}; const x = import(name); const y = require(name);", "sample.jsx"), []);
  assert.deepEqual(extractModuleSpecifiers("import value from './value.js';", "sample.js"), ["./value.js"]);
  assert.deepEqual(extractModuleSpecifiers("import value from './value.ts';", "sample.mts"), ["./value.ts"]);
});

test("covers server-only module matching categories and safe modules", () => {
  const root = [{ path: ".", manifest: manifest("root") }];
  const files = [
    { path: "app/client.tsx", content: '"use client"; import "node:path"; import "pg/lib/client"; import "../server/config.js"; import "react";' },
  ];
  const errors = validateSourceBoundaries({ files, packages: root });
  assert.equal(errors.filter(error => error.includes("Browser entry imports server-only module")).length, 3);
});

test("covers global path prefixes, empty changed paths, and duplicate consumers", () => {
  const global = calculateChangeImpact({ changedPaths: ["docs/architecture/new.md"], packages });
  assert.deepEqual(global.requiredPackages, packages.map(item => item.manifest.name).sort());
  assert.deepEqual(calculateChangeImpact({ changedPaths: [], packages }).requiredPackages, []);
  const duplicateConsumers = calculateChangeImpact({
    changedPaths: ["packages/sso-contracts/src/types.ts"],
    packages: [
      { path: ".", manifest: manifest("root") },
      { path: "packages/sso-contracts", manifest: manifest("@pkg/contracts") },
      { path: "packages/sso-sdk", manifest: manifest("@pkg/sdk", { dependencies: { "@pkg/contracts": "workspace:*" } }) },
      { path: "apps/sso", manifest: manifest("@app/sso", { dependencies: { "@pkg/contracts": "workspace:*", "@pkg/sdk": "workspace:*" } }) },
    ],
  });
  assert.deepEqual(duplicateConsumers.requiredPackages, ["@app/sso", "@pkg/contracts", "@pkg/sdk"]);
});

test("rejects empty CI owner lists and accepts a complete multi-job mapping", () => {
  const empty = validateRequiredJobCoverage({
    requiredPackages: ["@pkg/config"],
    packages,
    jobOwners: { "@pkg/config": [] },
    observedJobs: [],
  });
  assert.ok(empty.errors.some(error => error.includes("no CI job owner")));
  const complete = validateRequiredJobCoverage({
    requiredPackages: ["@app/sso", "@app/calendar"],
    packages,
    jobOwners: { "@app/sso": ["sso-ci", "shared-ci"], "@app/calendar": ["calendar-ci"] },
    observedJobs: ["sso-ci", "shared-ci", "calendar-ci"],
  });
  assert.deepEqual(complete.errors, []);
  assert.deepEqual(complete.requiredJobs, ["calendar-ci", "shared-ci", "sso-ci"]);
});


test("covers self-referenced external dependencies and empty alias targets", () => {
  assert.deepEqual(validatePackageGraph([
    { path: ".", manifest: manifest("root", { dependencies: { root: "1.0.0" } }) },
  ]), []);
  const errors = validateSourceBoundaries({
    files: [{ path: "apps/sso/src/a.ts", content: "import missing from '@missing/path'; import absent from './absent.js';" }],
    packages,
    aliases: { "@missing/*": [] },
  });
  assert.deepEqual(errors, []);
});

test("covers browser dependency cycles without revisiting modules", () => {
  const root = [{ path: ".", manifest: manifest("root") }];
  const files = [
    { path: "app/a.tsx", content: '"use client"; import "./b.js";' },
    { path: "app/b.ts", content: 'import "./a.js"; export const value = 1;' },
  ];
  assert.deepEqual(validateSourceBoundaries({ files, packages: root }), []);
});

test("covers mixed global and package changes and empty path filtering", () => {
  const result = calculateChangeImpact({
    changedPaths: ["", "app/page.tsx", "pnpm-lock.yaml"],
    packages: [{ path: ".", manifest: manifest("root") }],
  });
  assert.deepEqual(result.requiredPackages, ["root"]);
  assert.deepEqual(result.errors, []);
});

test("covers non-workspace dependency values during reverse impact traversal", () => {
  const result = calculateChangeImpact({
    changedPaths: ["packages/sso-contracts/src/types.ts"],
    packages: [
      { path: ".", manifest: manifest("root") },
      { path: "packages/sso-contracts", manifest: manifest("@pkg/contracts") },
      { path: "apps/sso", manifest: manifest("@app/sso", { dependencies: { "@pkg/contracts": "1.0.0", ignored: 7 } }) },
    ],
  });
  assert.deepEqual(result.requiredPackages, ["@pkg/contracts"]);
});


test("covers unmatched alias prefixes and missing reverse dependency targets", () => {
  const sourceErrors = validateSourceBoundaries({
    files: [{ path: "apps/sso/src/a.ts", content: "import x from '@not-mapped/value';" }],
    packages,
    aliases: { "@mapped/*": ["apps/calendar/src/*"] },
  });
  assert.deepEqual(sourceErrors, []);
  const impact = calculateChangeImpact({
    changedPaths: ["packages/sso-contracts/types.ts"],
    packages: [
      { path: ".", manifest: manifest("root") },
      { path: "packages/sso-contracts", manifest: manifest("@pkg/contracts") },
      { path: "apps/sso", manifest: manifest("@app/sso", { dependencies: { "@missing/consumer": "workspace:*" } }) },
    ],
  });
  assert.deepEqual(impact.requiredPackages, ["@pkg/contracts"]);
});


test("covers alternate contracts, SDK, and config package directory conventions", () => {
  const graph = [
    { path: ".", manifest: manifest("root", { dependencies: {
      "@contracts/a": "workspace:*",
      "@contracts/b": "workspace:*",
      "@sdk/a": "workspace:*",
      "@sdk/b": "workspace:*",
      "@config": "workspace:*",
    } }) },
    { path: "modules/sso-contracts", manifest: manifest("@contracts/a") },
    { path: "modules/contracts", manifest: manifest("@contracts/b") },
    { path: "modules/sso-sdk", manifest: manifest("@sdk/a", { dependencies: { "@contracts/a": "workspace:*" } }) },
    { path: "modules/sdk", manifest: manifest("@sdk/b", { dependencies: { "@contracts/b": "workspace:*" } }) },
    { path: "modules/config", manifest: manifest("@config") },
  ];
  assert.deepEqual(validatePackageGraph(graph), []);
});


test("covers tsconfig alias suffix mismatch after a matching prefix", () => {
  const errors = validateSourceBoundaries({
    files: [{ path: "apps/sso/src/a.ts", content: "import x from '@lib/file.ts';" }],
    packages,
    aliases: { "@lib/*.js": ["apps/calendar/src/*.ts"] },
  });
  assert.deepEqual(errors, []);
});

test("covers a string directive that is not the client directive", () => {
  const errors = validateSourceBoundaries({
    files: [{ path: "app/server-page.tsx", content: '"use strict"; export default 1;' }],
    packages: [{ path: ".", manifest: manifest("root") }],
  });
  assert.deepEqual(errors, []);
});

test("covers changed paths that equal a package root", () => {
  const result = calculateChangeImpact({ changedPaths: ["apps/sso"], packages });
  assert.ok(result.requiredPackages.includes("@app/sso"));
  assert.deepEqual(result.errors, []);
});


test("rejects SDK source importing app source and ignores an unowned importer", () => {
  const sourceErrors = validateSourceBoundaries({
    files: [
      { path: "packages/sso-sdk/src/index.ts", content: "import app from '@app/sso/private';" },
      { path: "apps/sso/src/private.ts", content: "export const app = 1;" },
      { path: "orphan/source.ts", content: "import app from '@app/sso/private';" },
    ],
    packages: [
      { path: "apps/sso", manifest: manifest("@app/sso") },
      { path: "packages/sso-sdk", manifest: manifest("@pkg/sdk") },
    ],
  });
  assert.ok(sourceErrors.some(error => error.includes("must not import app source")));
});


test("covers all path ownership and package classification branches directly", () => {
  assert.equal(inside("apps/sso/a.ts", "."), true);
  assert.equal(inside("apps/sso", "apps/sso"), true);
  assert.equal(inside("apps/sso/a.ts", "apps/sso"), true);
  assert.equal(inside("apps/calendar/a.ts", "apps/sso"), false);
  assert.equal(packageKind("."), "root");
  assert.equal(packageKind("apps/sso"), "app");
  assert.equal(packageKind("packages/sso-contracts"), "contracts");
  assert.equal(packageKind("modules/sso-contracts"), "contracts");
  assert.equal(packageKind("modules/contracts"), "contracts");
  assert.equal(packageKind("packages/sso-sdk"), "sdk");
  assert.equal(packageKind("modules/sso-sdk"), "sdk");
  assert.equal(packageKind("modules/sdk"), "sdk");
  assert.equal(packageKind("packages/config"), "config");
  assert.equal(packageKind("modules/config"), "config");
  assert.equal(packageKind("tools/other"), "package");
});

test("covers alias and local import resolution outcomes directly", () => {
  assert.equal(resolveAlias("@exact", { "@exact": ["app/exact.ts"] }), "app/exact.ts");
  assert.equal(resolveAlias("@lib/file.js", { "@lib/*.js": ["lib/*.ts"] }), "lib/file.ts");
  assert.equal(resolveAlias("@no/file", { "@yes/*": ["yes/*"] }), null);
  assert.equal(resolveAlias("@empty/file", { "@empty/*": [] }), null);
  assert.equal(resolveLocalSpecifier("app/page.ts", "./child.js", {}), "app/child.js");
  assert.equal(resolveLocalSpecifier("app/page.ts", "@/lib/db", {}), "lib/db");
  assert.equal(resolveLocalSpecifier("app/page.ts", "@alias/item", { "@alias/*": ["src/*"] }), "src/item");
  assert.equal(resolveLocalSpecifier("app/page.ts", "react", {}), null);
});

test("covers owner lookup and client-entry classification directly", () => {
  const ownerPackages = [
    { path: ".", manifest: manifest("root") },
    { path: "apps/sso", manifest: manifest("@app/sso") },
  ];
  assert.equal(findOwner("apps/sso/page.tsx", ownerPackages).manifest.name, "@app/sso");
  assert.equal(findOwner("orphan/page.tsx", [{ path: "apps/sso", manifest: manifest("@app/sso") }]), null);
  assert.equal(isClientEntry({ path: "app/a.tsx", content: '"use client";' }), true);
  assert.equal(isClientEntry({ path: "app/a.tsx", content: '"use strict";' }), false);
  assert.equal(isClientEntry({ path: "app/a.tsx", content: "import x from 'react';" }), false);
  assert.equal(isClientEntry({ path: "app/a.tsx", content: "export default 1;", browserEntry: true }), true);
  assert.equal(isClientEntry({ path: "app/a.tsx", content: "export default 1;" }), false);
});

test("covers each server-only specifier classifier branch directly", () => {
  assert.equal(isServerOnlySpecifier("pg"), true);
  assert.equal(isServerOnlySpecifier("node:path"), true);
  assert.equal(isServerOnlySpecifier("pg/lib/client"), true);
  assert.equal(isServerOnlySpecifier("../server/secrets/key.js"), true);
  assert.equal(isServerOnlySpecifier("react"), false);
});


test("ignores dynamic import and require calls without literal arguments", () => {
  assert.deepEqual(extractModuleSpecifiers("const a = import(); const b = require();"), []);
});


test("covers empty source scans, AST files, and required-job sets", () => {
  assert.deepEqual(validateSourceBoundaries({ files: [], packages: [] }), []);
  assert.deepEqual(extractModuleSpecifiers(""), []);
  assert.deepEqual(validateRequiredJobCoverage({
    requiredPackages: [],
    packages: [],
    jobOwners: {},
    observedJobs: [],
  }), { requiredJobs: [], errors: [] });
});


test("covers implicit root package paths and default alias map", () => {
  const implicitRoot = [{ manifest: manifest("root") }];
  assert.deepEqual(validatePackageGraph(implicitRoot), []);
  assert.deepEqual(validateSourceBoundaries({
    files: [{ path: "app/page.tsx", content: "export default 1;" }],
    packages: implicitRoot,
  }), []);
  assert.deepEqual(calculateChangeImpact({ changedPaths: ["app/page.tsx"], packages: implicitRoot }), {
    requiredPackages: ["root"],
    errors: [],
  });
  assert.equal(resolveAlias("@missing/path"), null);
});


const explicitSdkExports = {
  ".": { types: "./dist/index.d.ts", browser: "./dist/browser.js", node: "./dist/server.js" },
  "./browser": "./dist/browser.js",
  "./server": "./dist/server.js",
};

test("accepts explicit workspace export subpaths with separated browser and server targets", () => {
  const graph = [
    { path: ".", manifest: manifest("root") },
    { path: "apps/sso", manifest: manifest("@app/sso", { dependencies: { "@pkg/sdk": "workspace:*" } }) },
    { path: "packages/sso-sdk", manifest: manifest("@pkg/sdk", { exports: explicitSdkExports }) },
  ];
  assert.deepEqual(validatePackageGraph(graph), []);
  const files = [
    { path: "apps/sso/src/client.tsx", content: '"use client"; import sdk from "@pkg/sdk/browser";' },
    { path: "apps/sso/src/server.ts", content: 'import sdk from "@pkg/sdk/server";' },
  ];
  assert.deepEqual(validateSourceBoundaries({ files, packages: graph }), []);
});

test("rejects undeclared workspace imports, unexported subpaths, and mixed browser/server entrypoints", () => {
  const graph = [
    { path: ".", manifest: manifest("root") },
    { path: "apps/sso", manifest: manifest("@app/sso") },
    { path: "packages/sso-sdk", manifest: manifest("@pkg/sdk", { exports: explicitSdkExports }) },
  ];
  const files = [
    { path: "apps/sso/src/client.tsx", content: '"use client"; import sdk from "@pkg/sdk/server"; import missing from "@pkg/sdk/private";' },
    { path: "apps/sso/src/server.ts", content: 'import sdk from "@pkg/sdk/browser";' },
  ];
  const errors = validateSourceBoundaries({ files, packages: graph });
  assert.ok(errors.some(error => error.includes("without a declared workspace dependency")));
  assert.ok(errors.some(error => error.includes("does not explicitly export imported subpath")));
  assert.ok(errors.some(error => error.includes("Browser entry must not import server export")));
  assert.ok(errors.some(error => error.includes("Server entry must not import browser/client export")));
});

test("rejects wildcard, malformed, empty, and mixed export maps", () => {
  const errors = validatePackageGraph([
    { path: ".", manifest: manifest("root") },
    { path: "packages/wild", manifest: manifest("@pkg/wild", { exports: { "./*": "./dist/*.js" } }) },
    { path: "packages/mixed", manifest: manifest("@pkg/mixed", { exports: { ".": "./index.js", browser: "./browser.js" } }) },
    { path: "packages/empty", manifest: manifest("@pkg/empty", { exports: {} }) },
    { path: "packages/invalid", manifest: manifest("@pkg/invalid", { exports: null }) },
    { path: "packages/bad-browser", manifest: manifest("@pkg/bad-browser", { exports: { "./browser": "./server/index.js" } }) },
    { path: "packages/bad-server", manifest: manifest("@pkg/bad-server", { exports: { "./server": "./browser/index.js" } }) },
  ]);
  assert.ok(errors.some(error => error.includes("wildcard")));
  assert.ok(errors.some(error => error.includes("mix export subpaths")));
  assert.ok(errors.some(error => error.includes("has no string target")));
  assert.ok(errors.some(error => error.includes("invalid exports map")));
  assert.ok(errors.some(error => error.includes("Browser/client export")));
  assert.ok(errors.some(error => error.includes("Server export")));
});


test("covers string and condition-based package exports including array targets", () => {
  const graph = [
    { path: ".", manifest: manifest("root") },
    { path: "apps/sso", manifest: manifest("@app/sso", { dependencies: { "@pkg/sdk": "workspace:*", "@pkg/string": "workspace:*" } }) },
    { path: "packages/sso-sdk", manifest: manifest("@pkg/sdk", { exports: {
      ".": { browser: ["./browser/a.js", "./browser/b.js"], node: "./server/index.js" },
    } }) },
    { path: "packages/string", manifest: manifest("@pkg/string", { exports: "./index.js" }) },
  ];
  assert.deepEqual(validatePackageGraph(graph), []);
  const files = [
    { path: "apps/sso/src/client.tsx", content: '"use client"; import sdk from "@pkg/sdk";' },
    { path: "apps/sso/src/server.ts", content: 'import sdk from "@pkg/string";' },
    { path: "apps/sso/src/invalid-client.tsx", content: '"use client"; import sdk from "@pkg/string";' },
    { path: "apps/sso/src/unexported.ts", content: 'import sdk from "@pkg/string/server";' },
  ];
  const errors = validateSourceBoundaries({ files, packages: graph });
  assert.ok(errors.some(error => error.includes("must import an explicit browser/client export")));
  assert.ok(errors.some(error => error.includes("does not explicitly export imported subpath")));
});

test("covers invalid array exports and null export maps in package import validation", () => {
  const graph = [
    { path: ".", manifest: manifest("root") },
    { path: "apps/sso", manifest: manifest("@app/sso", { dependencies: { "@pkg/array": "workspace:*", "@pkg/null": "workspace:*" } }) },
    { path: "packages/array", manifest: manifest("@pkg/array", { exports: ["./index.js"] }) },
    { path: "packages/null", manifest: manifest("@pkg/null", { exports: null }) },
  ];
  const graphErrors = validatePackageGraph(graph);
  assert.ok(graphErrors.some(error => error.includes("invalid exports map")));
  const sourceErrors = validateSourceBoundaries({
    files: [
      { path: "apps/sso/src/array.ts", content: 'import item from "@pkg/array";' },
      { path: "apps/sso/src/null.ts", content: 'import item from "@pkg/null";' },
    ],
    packages: graph,
  });
  assert.ok(sourceErrors.some(error => error.includes("does not explicitly export imported subpath")));
});


test("covers condition-only export maps, missing condition-map subpaths, and export condition arrays", () => {
  const graph = [
    { path: ".", manifest: manifest("root") },
    { path: "apps/sso", manifest: manifest("@app/sso", { dependencies: { "@pkg/conditional": "workspace:*" } }) },
    { path: "packages/conditional", manifest: manifest("@pkg/conditional", { exports: {
      browser: "./browser.js",
      node: "./server.js",
    } }) },
  ];
  assert.deepEqual(validatePackageGraph(graph), []);
  const errors = validateSourceBoundaries({
    files: [{ path: "apps/sso/src/client.tsx", content: '"use client"; import missing from "@pkg/conditional/private";' }],
    packages: graph,
  });
  assert.ok(errors.some(error => error.includes("does not explicitly export imported subpath")));
  assert.equal(hasExportSubpath({ browser: "./browser.js" }, "./private"), false);
  assert.equal(hasExportSubpath({ browser: "./browser.js" }, "."), true);
  assert.equal(hasExportCondition([{ browser: "./browser.js" }, { node: "./server.js" }], ["browser"]), true);
  assert.equal(hasExportCondition(["./browser.js"], ["browser"]), false);
});


test("follows package browser export entries into transitive source imports", () => {
  const graph = [
    { path: ".", manifest: manifest("root") },
    { path: "apps/sso", manifest: manifest("@app/sso", { dependencies: { "@pkg/sdk": "workspace:*" } }) },
    { path: "packages/sso-sdk", manifest: manifest("@pkg/sdk", { exports: {
      "./browser": "./src/browser.js",
      "./server": "./src/server.js",
    } }) },
  ];
  const files = [
    { path: "apps/sso/src/client.tsx", content: '"use client"; import sdk from "@pkg/sdk/browser";' },
    { path: "packages/sso-sdk/src/browser.ts", content: "import pg from 'pg'; export { pg };" },
    { path: "packages/sso-sdk/src/server.ts", content: "export const server = true;" },
  ];
  const errors = validateSourceBoundaries({ files, packages: graph });
  assert.ok(errors.some(error => error.includes("Browser dependency graph reaches server-only module pg")));
});

test("selects browser and server conditional export targets and resolves source files", () => {
  const conditional = { browser: "./src/browser.js", node: "./src/server.js" };
  assert.deepEqual(getExportMapping({ ".": conditional }, "."), conditional);
  assert.equal(getExportMapping({ "./browser": "./src/browser.js" }, "./server"), null);
  assert.deepEqual(collectSelectedExportTargets(conditional, true), ["./src/browser.js"]);
  assert.deepEqual(collectSelectedExportTargets(conditional, false), ["./src/server.js"]);
  assert.deepEqual(collectSelectedExportTargets(["./a.js", "./b.js"], true), ["./a.js", "./b.js"]);
  assert.deepEqual(collectSelectedExportTargets(null, true), []);
  const fileMap = new Map([["packages/sdk/src/browser.ts", {}]]);
  assert.equal(resolvePackageExportFile("packages/sdk", "./src/browser.js", fileMap), "packages/sdk/src/browser.ts");
  assert.equal(resolvePackageExportFile("packages/sdk", "../outside.js", fileMap), null);
  assert.equal(resolvePackageExportFile("packages/sdk", "./missing.js", fileMap), null);
});


test("covers condition-only root exports, unmatched export conditions, and TypeScript targets", () => {
  const conditionMap = { browser: "./browser.js", node: "./server.js" };
  assert.equal(getExportMapping(conditionMap, "."), conditionMap);
  assert.deepEqual(collectSelectedExportTargets({ development: "./dev.js" }, true), []);
  const fileMap = new Map([["packages/sdk/src/server.ts", {}]]);
  assert.equal(resolvePackageExportFile("packages/sdk", "./src/server.ts", fileMap), "packages/sdk/src/server.ts");
});


function assetOwnershipFixture() {
  return {
    ownerValues: ["sso", "calendar"],
    runtimeValues: ["server", "documentation"],
    source: { trackedBlobCount: 2 },
    summary: {
      trackedBlobCount: 2,
      ownerCounts: { sso: 1, calendar: 1 },
      reviewRequiredCount: 1,
      reviewRequired: [{ path: "docs/review.md" }],
    },
    entries: [
      { path: "app/service.ts", owner: "sso", domain: "identity", runtime: "server", target: "apps/sso/service.ts", shared: false, splitRequired: false, disposition: "PROPOSED", note: "SSO service." },
      { path: "docs/review.md", owner: "calendar", domain: "governance", runtime: "documentation", target: "docs/review.md", shared: true, splitRequired: true, disposition: "REVIEW_REQUIRED", note: "Needs owner review." },
    ],
  };
}

test("validates complete asset inventory and blocks workspace creation until review entries are resolved", () => {
  const manifest = assetOwnershipFixture();
  assert.deepEqual(validateAssetOwnershipManifest({ manifest, trackedPaths: ["app/service.ts", "docs/review.md"] }), []);
  const blocked = validateAssetOwnershipManifest({ manifest, trackedPaths: ["app/service.ts", "docs/review.md"], workspaceDeclared: true });
  assert.ok(blocked.some(error => error.includes("Workspace creation/source migration is blocked")));
  manifest.entries[1].disposition = "PROPOSED";
  manifest.summary.reviewRequiredCount = 0;
  manifest.summary.reviewRequired = [];
  assert.deepEqual(validateAssetOwnershipManifest({ manifest, trackedPaths: ["app/service.ts", "docs/review.md"], workspaceDeclared: true }), []);
});

test("fails closed for malformed asset manifest roots and ownership vocabularies", () => {
  assert.ok(validateAssetOwnershipManifest({ manifest: null, trackedPaths: [] }).some(error => error.includes("must be an object")));
  assert.ok(validateAssetOwnershipManifest({ manifest: [], trackedPaths: [] }).some(error => error.includes("must be an object")));
  assert.ok(validateAssetOwnershipManifest({ manifest: {}, trackedPaths: [] }).some(error => error.includes("entries must be an array")));
  assert.ok(validateAssetOwnershipManifest({ manifest: { entries: [] }, trackedPaths: null }).some(error => error.includes("paths must be an array")));
  const manifest = assetOwnershipFixture();
  manifest.ownerValues = "sso";
  manifest.runtimeValues = null;
  const errors = validateAssetOwnershipManifest({ manifest, trackedPaths: ["app/service.ts", "docs/review.md"] });
  assert.ok(errors.some(error => error.includes("declare owner values")));
  assert.ok(errors.some(error => error.includes("declare runtime values")));
  assert.ok(errors.some(error => error.includes("unknown owner")));
  assert.ok(errors.some(error => error.includes("unknown runtime")));
  const emptyVocabularies = assetOwnershipFixture();
  emptyVocabularies.ownerValues = [];
  emptyVocabularies.runtimeValues = [];
  const emptyErrors = validateAssetOwnershipManifest({ manifest: emptyVocabularies, trackedPaths: ["app/service.ts", "docs/review.md"] });
  assert.ok(emptyErrors.some(error => error.includes("declare owner values")));
  assert.ok(emptyErrors.some(error => error.includes("declare runtime values")));
});

test("rejects duplicate vocabularies, malformed entries, and invalid entry fields", () => {
  const manifest = assetOwnershipFixture();
  manifest.ownerValues = ["sso", "sso"];
  manifest.runtimeValues = ["server", "server"];
  manifest.entries = [
    null,
    [],
    { path: "", owner: "unknown", domain: "", runtime: "unknown", target: "", shared: "false", splitRequired: 1, disposition: "INVALID", note: "" },
    { path: 7, owner: "sso", domain: "identity", runtime: "server", target: "apps/sso/invalid.ts", shared: false, splitRequired: false, disposition: "PROPOSED", note: "Invalid path type." },
    { path: "app/service.ts", owner: "sso", domain: "identity", runtime: "server", target: "apps/sso/service.ts", shared: false, splitRequired: false, disposition: "PROPOSED", note: "Duplicate." },
    { path: "app/service.ts", owner: "sso", domain: "identity", runtime: "server", target: "apps/sso/duplicate.ts", shared: false, splitRequired: false, disposition: "PROPOSED", note: "Duplicate path." },
  ];
  manifest.source.trackedBlobCount = 2;
  manifest.summary.trackedBlobCount = 2;
  manifest.summary.ownerCounts = { sso: 1, unknown: 1 };
  manifest.summary.reviewRequiredCount = 0;
  manifest.summary.reviewRequired = [];
  const errors = validateAssetOwnershipManifest({ manifest, trackedPaths: ["app/service.ts", "app/service.ts", "orphan.ts", "", 7] });
  for (const expected of [
    "owner values must be unique","runtime values must be unique","non-empty strings","must be unique",
    "entries must be objects","path must be a non-empty string","unknown owner","unknown runtime",
    "must declare a domain","must declare a target","shared as a boolean","splitRequired as a boolean",
    "invalid disposition","evidence note","Duplicate asset ownership entry path","Tracked path is missing",
    "summary count does not match entries","summary contains an unknown owner",
  ]) assert.ok(errors.some(error => error.includes(expected)), expected);
});

test("rejects stale counts, missing/untracked entries, and inconsistent review summaries", () => {
  const manifest = assetOwnershipFixture();
  manifest.source.trackedBlobCount = 99;
  manifest.summary.trackedBlobCount = 99;
  manifest.summary.ownerCounts = [];
  manifest.summary.reviewRequiredCount = 0;
  manifest.summary.reviewRequired = [{ path: "docs/unexpected.md" }, { path: "docs/unexpected.md" }, { path: "other.md" }, { path: "another.md" }];
  manifest.entries.push({ path: "untracked.ts", owner: "sso", domain: "identity", runtime: "server", target: "apps/sso/untracked.ts", shared: false, splitRequired: false, disposition: "REVIEW_REQUIRED", note: "Missing from tracked files." });
  manifest.entries.push({ path: "untracked-too.ts", owner: "sso", domain: "identity", runtime: "server", target: "apps/sso/untracked-too.ts", shared: false, splitRequired: false, disposition: "REVIEW_REQUIRED", note: "Another missing tracked path." });
  const errors = validateAssetOwnershipManifest({ manifest, trackedPaths: ["app/service.ts"] });
  for (const expected of [
    "source trackedBlobCount","summary trackedBlobCount","untracked path","ownerCounts must be an object",
    "reviewRequiredCount does not match","reviewRequired paths do not match","reviewRequired paths must be unique",
    "reviewRequired summary is missing","reviewRequired summary contains unexpected",
  ]) assert.ok(errors.some(error => error.includes(expected)), expected);
});

test("rejects malformed summary and missing review arrays", () => {
  const manifest = assetOwnershipFixture();
  manifest.summary = null;
  assert.ok(validateAssetOwnershipManifest({ manifest, trackedPaths: ["app/service.ts", "docs/review.md"] }).some(error => error.includes("summary must be an object")));
  const missingReviewArray = assetOwnershipFixture();
  missingReviewArray.summary.reviewRequired = null;
  const missingReviewErrors = validateAssetOwnershipManifest({ manifest: missingReviewArray, trackedPaths: ["app/service.ts", "docs/review.md"] });
  assert.ok(missingReviewErrors.some(error => error.includes("reviewRequired must be an array")));
  const another = assetOwnershipFixture();
  another.summary.reviewRequired = [null, { path: "extra.md" }];
  const malformedReview = validateAssetOwnershipManifest({ manifest: another, trackedPaths: ["app/service.ts", "docs/review.md"] });
  assert.ok(malformedReview.some(error => error.includes("reviewRequired paths do not match entries")));
});


test("accepts exactly the five approved workspace package paths", () => {
  const expected = [
    "apps/sso",
    "apps/calendar",
    "packages/sso-contracts",
    "packages/sso-sdk",
    "packages/config",
  ];
  assert.deepEqual(validateWorkspaceSet(expected), []);
  const duplicate = validateWorkspaceSet([...expected, "apps/sso"]);
  assert.ok(duplicate.some(error => error.includes("must be unique")));
  const invalid = validateWorkspaceSet(["apps/sso", "apps/extra", null]);
  assert.ok(invalid.some(error => error.includes("non-empty strings")));
  assert.ok(invalid.some(error => error.includes("Missing approved workspace package")));
  assert.ok(invalid.some(error => error.includes("Unapproved workspace package")));
  assert.ok(validateWorkspaceSet(null).some(error => error.includes("must be an array")));
});
