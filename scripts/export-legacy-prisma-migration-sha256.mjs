import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import process from "node:process";

const root = resolve("archive/prisma-migrations");
const output = resolve(process.argv[2] ?? "artifacts/legacy-prisma-migrations-sha256.json");
const entries = await readdir(root, { withFileTypes: true });
const directories = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
const files = {};
for (const directory of directories) {
  const relativePath = `archive/prisma-migrations/${directory}/migration.sql`;
  const bytes = await readFile(join(root, directory, "migration.sql"));
  files[relativePath] = createHash("sha256").update(bytes).digest("hex");
}
if (directories.length !== 28 || Object.keys(files).length !== 28) {
  throw new Error(`Expected exactly 28 historical Prisma migrations; found ${directories.length} migration directories.`);
}
const manifest = { formatVersion: 1, algorithm: "SHA-256", baselineCommit: process.env.LEGACY_PRISMA_MIGRATION_BASELINE_COMMIT ?? process.env.GITHUB_SHA ?? "local-generation", fileCount: Object.keys(files).length, files };
await writeFile(output, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Exported SHA-256 digests for ${manifest.fileCount} historical Prisma migrations: ${output}`);
