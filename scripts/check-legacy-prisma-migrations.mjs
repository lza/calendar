import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import { resolve, sep } from "node:path";

const manifest = JSON.parse(await readFile(resolve("archive/prisma-migrations/legacy-sha256.json"), "utf8"));
const root = resolve("archive/prisma-migrations");

if (manifest.formatVersion !== 1 || manifest.algorithm !== "SHA-256") throw new Error("Unsupported legacy migration manifest format.");
if (manifest.fileCount !== 28 || !Number.isSafeInteger(manifest.fileCount)) throw new Error("Expected exactly 28 historical migration files.");
if (typeof manifest.baselineCommit !== "string" || !/^[0-9a-f]{40}$/.test(manifest.baselineCommit)) throw new Error("Invalid baselineCommit.");
if (!manifest.files || typeof manifest.files !== "object" || Array.isArray(manifest.files)) throw new Error("Manifest files must be an object.");

const paths = Object.keys(manifest.files).sort();
if (paths.length !== manifest.fileCount) throw new Error("Manifest path count does not match fileCount.");
const expectedDirectories = [];
for (const path of paths) {
  const match = /^archive\/prisma-migrations\/([^/]+)\/migration\.sql$/.exec(path);
  if (!match) throw new Error("Unexpected manifest path: " + path);
  if (typeof manifest.files[path] !== "string" || !/^[0-9a-f]{64}$/.test(manifest.files[path])) throw new Error("Invalid SHA-256 digest: " + path);
  expectedDirectories.push(match[1]);
}
const actualDirectories = (await readdir(root, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
const sortedExpected = [...expectedDirectories].sort();
if (new Set(sortedExpected).size !== sortedExpected.length) throw new Error("Duplicate migration directory in manifest.");
if (JSON.stringify(actualDirectories) !== JSON.stringify(sortedExpected)) {
  const missing = sortedExpected.filter((name) => !actualDirectories.includes(name));
  const added = actualDirectories.filter((name) => !sortedExpected.includes(name));
  throw new Error(`Legacy migration directory set changed. Missing: [${missing.join(", ")}]; added: [${added.join(", ")}].`);
}
for (const path of paths) {
  const absolute = resolve(path);
  if (!absolute.startsWith(resolve(".") + sep)) throw new Error("Path escapes repository root: " + path);
  const info = await lstat(absolute);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error("Migration must be a regular file: " + path);
  const digest = createHash("sha256").update(await readFile(absolute)).digest("hex");
  if (digest !== manifest.files[path]) throw new Error(`Historical migration changed: ${path}\nExpected: ${manifest.files[path]}\nActual:   ${digest}`);
}
console.log(`Verified ${manifest.fileCount} immutable historical Prisma migrations (baseline ${manifest.baselineCommit}).`);
