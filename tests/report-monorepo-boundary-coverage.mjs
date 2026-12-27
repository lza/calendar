import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const directory = process.argv[2];
if (!directory) process.exit(0);
let files = [];
try { files = await readdir(directory); } catch { process.exit(0); }
const sourcePath = "scripts/lib/monorepo-boundary-policy.mjs";
let source = "";
try { source = await readFile(sourcePath, "utf8"); } catch { process.exit(0); }
const lineAt = offset => source.slice(0, offset).split("\n").length;
const findings = [];
for (const file of files.filter(name => name.endsWith(".json"))) {
  const coverage = JSON.parse(await readFile(path.join(directory, file), "utf8"));
  for (const script of coverage.result ?? []) {
    if (!script.url?.endsWith("/scripts/lib/monorepo-boundary-policy.mjs")) continue;
    for (const fn of script.functions ?? []) {
      const ranges = fn.ranges ?? [];
      const parent = ranges[0];
      for (const range of ranges.slice(1)) {
        if (range.count === 0 && parent?.count > 0 && range.endOffset > range.startOffset) {
          findings.push({
            functionName: fn.functionName || "(anonymous)",
            startLine: lineAt(range.startOffset),
            endLine: lineAt(range.endOffset),
            snippet: source.slice(range.startOffset, range.endOffset).trim().replaceAll("\n", " ").slice(0, 180),
          });
        }
      }
    }
  }
}
if (findings.length) {
  console.log("Unexecuted V8 block ranges in monorepo boundary policy:");
  for (const finding of findings) console.log(JSON.stringify(finding));
} else {
  console.log("No zero-count nested V8 block ranges were emitted for the monorepo policy file.");
}
