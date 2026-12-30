import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { parse as parseYaml } from "yaml";
import {
  calculateChangeImpact,
  isIgnoredDirectory,
  validatePackageGraph,
  validateRequiredJobCoverage,
  validateSourceBoundaries,
  validateAssetOwnershipManifest,
  validateWorkspaceSet,
} from "./lib/monorepo-boundary-policy.mjs";

const root = process.cwd();
const rootManifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const workspacePath = path.join(root, "pnpm-workspace.yaml");
let workspacePatterns = [];
let workspaceManifestPresent = false;
try {
  const workspace = parseYaml(await readFile(workspacePath, "utf8"));
  workspaceManifestPresent = true;
  if (!Array.isArray(workspace?.packages)) throw new Error("pnpm-workspace.yaml must declare a packages array.");
  workspacePatterns = workspace.packages.filter(pattern => typeof pattern === "string");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
async function expandPattern(pattern) {
  const segments = pattern.replace(/^\.\//, "").split("/");
  const found = [];
  async function descend(current, index) {
    if (index === segments.length) {
      try { await readFile(path.join(root, current, "package.json"), "utf8"); found.push(current); } catch {}
      return;
    }
    const segment = segments[index];
    if (segment === "**") {
      await descend(current, index + 1);
      let entries = [];
      try { entries = await readdir(path.join(root, current), { withFileTypes: true }); } catch {}
      for (const entry of entries) if (entry.isDirectory() && !isIgnoredDirectory(entry.name)) await descend(path.posix.join(current, entry.name), index);
      return;
    }
    if (segment.includes("*")) {
      let entries = [];
      try { entries = await readdir(path.join(root, current), { withFileTypes: true }); } catch {}
      const expression = new RegExp("^" + segment.split("*").map(part => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$");
      for (const entry of entries) if (entry.isDirectory() && expression.test(entry.name)) await descend(path.posix.join(current, entry.name), index + 1);
      return;
    }
    await descend(path.posix.join(current, segment), index + 1);
  }
  await descend(".", 0);
  return found.map(item => item.replace(/^\.\//, ""));
}
const workspaceSet = new Set();
for (const pattern of workspacePatterns.filter(value => !value.startsWith("!"))) {
  for (const item of await expandPattern(pattern)) workspaceSet.add(item);
}
for (const pattern of workspacePatterns.filter(value => value.startsWith("!"))) {
  const excluded = new Set(await expandPattern(pattern.slice(1)));
  for (const item of excluded) workspaceSet.delete(item);
}
const packageManifests = [{ path: ".", manifest: rootManifest }];
for (const packagePath of [...workspaceSet].sort()) {
  const manifest = JSON.parse(await readFile(path.join(root, packagePath, "package.json"), "utf8"));
  packageManifests.push({ path: packagePath, manifest });
}

const errors = validatePackageGraph(packageManifests);
if (workspaceManifestPresent) {
  const expectedPatterns = ["apps/*", "packages/*"];
  if (workspacePatterns.length !== expectedPatterns.length ||
      expectedPatterns.some(pattern => !workspacePatterns.includes(pattern))) {
    errors.push("pnpm-workspace.yaml must declare exactly apps/* and packages/*.");
  }
  errors.push(...validateWorkspaceSet([...workspaceSet].sort()));
}
const assetManifestPath = path.join(root, "docs/architecture/stage-1-g4-asset-ownership-manifest.json");
let assetManifest;
try {
  assetManifest = JSON.parse(await readFile(assetManifestPath, "utf8"));
} catch (error) {
  errors.push("Unable to read G4 asset ownership manifest: " + error.message);
}
const trackedPaths = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
errors.push(...validateAssetOwnershipManifest({
  manifest: assetManifest,
  trackedPaths,
  workspaceDeclared: workspacePatterns.length > 0,
}));

async function walk(directory, output = []) {
  let entries = [];
  try { entries = await readdir(path.join(root, directory), { withFileTypes: true }); } catch { return output; }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!isIgnoredDirectory(entry.name)) await walk(path.posix.join(directory, entry.name), output);
    } else if (entry.isFile() && /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(entry.name)) {
      const relative = path.posix.join(directory, entry.name);
      const content = await readFile(path.join(root, relative), "utf8");
      output.push({ path: relative, content });
    }
  }
  return output;
}
const sourceFiles = await walk(".");
const tsconfig = JSON.parse(await readFile(path.join(root, "tsconfig.json"), "utf8"));
const aliases = tsconfig.compilerOptions?.paths ?? {};
errors.push(...validateSourceBoundaries({ files: sourceFiles, packages: packageManifests, aliases }));
let event = {};
try { event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, "utf8")); } catch {}
const base = event.pull_request?.base?.sha ?? event.before;
let changedPaths = [];
if (typeof base === "string" && /^[0-9a-f]{40}$/i.test(base) && !/^0+$/.test(base)) {
  changedPaths = execFileSync("git", ["diff", "--name-only", base + (event.pull_request ? "...HEAD" : " HEAD")], { encoding: "utf8" })
    .split(/\r?\n/).filter(Boolean);
} else {
  changedPaths = execFileSync("git", ["diff", "--name-only", "HEAD^", "HEAD"], { encoding: "utf8" }).split(/\r?\n/).filter(Boolean);
}
const impact = calculateChangeImpact({ changedPaths, packages: packageManifests });
errors.push(...impact.errors);
const workflow = await readFile(path.join(root, ".github/workflows/ci-checks.yml"), "utf8");
if (!workflow.includes("Enforce monorepo package/import/browser/server/change-impact boundaries") ||
    !workflow.includes("pnpm governance:check-monorepo-boundaries")) {
  errors.push("Shared CI is missing the required Monorepo G3 boundary gate.");
}
const jobOwners = Object.fromEntries(packageManifests.map(item => [item.manifest.name, ["ci"]]));
const coverage = validateRequiredJobCoverage({
  requiredPackages: impact.requiredPackages,
  packages: packageManifests,
  jobOwners,
  observedJobs: workflow.includes("  ci:") ? ["ci"] : [],
});
errors.push(...coverage.errors);
if (errors.length) {
  for (const error of errors) console.error("ERROR: " + error);
  process.exitCode = 1;
} else {
  console.log("Monorepo G3 boundary gate passed.");
  console.log("Packages: " + packageManifests.map(item => item.manifest.name).join(", "));
  console.log("Required packages: " + impact.requiredPackages.join(", "));
  console.log("Required CI jobs: " + coverage.requiredJobs.join(", "));
  console.log("Scanned source files: " + sourceFiles.length);
}
