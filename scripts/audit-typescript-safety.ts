import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const repositoryRoot = process.cwd();
const strict = process.argv.includes("--strict");
const excludedDirectories = new Set([
  ".git", ".next", "build", "coverage", "dist", "node_modules", "out", "generated",
]);
const sourceExtensions = new Set([".ts", ".tsx", ".mts", ".cts"]);

export type Finding = { file: string; line: number; category: string; detail: string };

export function findTypeScriptSafetyFindings(source: string, file: string): Finding[] {
  const sourceFile = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const findings: Finding[] = [];

  function addFinding(position: number, category: string, detail: string): void {
    const location = sourceFile.getLineAndCharacterOfPosition(position);
    findings.push({
      file: file.split(path.sep).join("/"),
      line: location.line + 1,
      category,
      detail,
    });
  }

  function visit(node: ts.Node): void {
    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      addFinding(node.getStart(sourceFile), "explicit-any", "Explicit any type");
    }
    if ((ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) &&
        node.type.kind === ts.SyntaxKind.AnyKeyword) {
      addFinding(node.getStart(sourceFile), "cast-as-any", "Type assertion to any");
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);

  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, source);
  while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken) {
    const kind = scanner.getToken();
    if (kind !== ts.SyntaxKind.SingleLineCommentTrivia &&
        kind !== ts.SyntaxKind.MultiLineCommentTrivia) continue;
    const comment = source.slice(scanner.getTokenPos(), scanner.getTextPos());
    const directives = [
      { pattern: /@ts-(?:ignore|nocheck|expect-error)\b/g, category: "typescript-suppression" },
      { pattern: /eslint-disable(?:-next-line|-line)?\b/g, category: "eslint-suppression" },
    ];
    for (const directive of directives) {
      for (const match of comment.matchAll(directive.pattern)) {
        addFinding(scanner.getTokenPos() + (match.index ?? 0), directive.category, match[0]);
      }
    }
  }

  return findings.sort((left, right) =>
    left.line - right.line || left.category.localeCompare(right.category),
  );
}

function collectSourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && excludedDirectories.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(absolute));
    } else if (entry.isFile() && sourceExtensions.has(path.extname(entry.name)) &&
      entry.name !== "next-env.d.ts") {
      files.push(absolute);
    }
  }
  return files;
}

function runAudit(): void {
  const findings: Finding[] = [];
  let scannedFiles = 0;
  for (const file of collectSourceFiles(repositoryRoot).sort()) {
    scannedFiles += 1;
    findings.push(...findTypeScriptSafetyFindings(
      readFileSync(file, "utf8"),
      path.relative(repositoryRoot, file),
    ));
  }

  findings.sort((left, right) =>
    left.file.localeCompare(right.file) || left.line - right.line || left.category.localeCompare(right.category),
  );
  const counts = new Map<string, number>();
  for (const finding of findings) counts.set(finding.category, (counts.get(finding.category) ?? 0) + 1);

  process.stdout.write("TypeScript safety escape-hatch inventory (AST + comment-token scan)\n");
  process.stdout.write(`Scanned source files: ${scannedFiles}\n`);
  process.stdout.write(`Total findings: ${findings.length}\n`);
  for (const [category, count] of [...counts.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    process.stdout.write(`  ${category}: ${count}\n`);
  }
  for (const finding of findings) {
    process.stdout.write(`- ${finding.file}:${finding.line} [${finding.category}] ${finding.detail}\n`);
  }

  if (strict && findings.length > 0) {
    process.stderr.write(`Strict TypeScript safety audit failed with ${findings.length} finding(s).\n`);
    process.exitCode = 1;
  } else if (strict) {
    process.stdout.write("Strict TypeScript safety audit passed.\n");
  } else {
    process.stdout.write("Report-only mode; findings do not fail the command. Use --strict only after the baseline is reviewed and remediated.\n");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runAudit();
}
