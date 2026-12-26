import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const repositoryRoot = process.cwd();
const baselinePath = path.join(repositoryRoot, "tsconfig.base.json");
const requiredBooleanOptions = [
  "strict",
  "noUncheckedIndexedAccess",
  "exactOptionalPropertyTypes",
  "noImplicitOverride",
  "noImplicitReturns",
  "noFallthroughCasesInSwitch",
  "useUnknownInCatchVariables",
  "noPropertyAccessFromIndexSignature",
  "isolatedModules",
  "verbatimModuleSyntax",
  "resolveJsonModule",
  "esModuleInterop",
  "forceConsistentCasingInFileNames",
  "skipLibCheck",
] as const;

function findTsconfigs(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (
      entry.isDirectory() &&
      ["node_modules", ".git", ".next", "dist", "coverage", "build", "out"].includes(entry.name)
    ) {
      continue;
    }

    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      found.push(...findTsconfigs(absolutePath));
    } else if (/^tsconfig(?:\.[^/]+)?\.json$/.test(entry.name)) {
      found.push(absolutePath);
    }
  }
  return found;
}

function configExtendsRepositoryBaseline(
  configPath: string,
  visited = new Set<string>(),
): boolean {
  const normalizedPath = path.resolve(configPath);
  if (normalizedPath === baselinePath) return true;
  if (visited.has(normalizedPath)) return false;
  visited.add(normalizedPath);

  const source = readFileSync(normalizedPath, "utf8");
  const parsed = ts.parseConfigFileTextToJson(normalizedPath, source);
  if (parsed.error || !parsed.config || typeof parsed.config !== "object") return false;

  const parents = Array.isArray(parsed.config.extends)
    ? parsed.config.extends
    : [parsed.config.extends];
  for (const parent of parents) {
    if (typeof parent !== "string") continue;
    const parentPath = path.resolve(path.dirname(normalizedPath), parent);
    const candidates = [
      parentPath,
      parentPath.endsWith(".json") ? parentPath : `${parentPath}.json`,
      path.join(parentPath, "tsconfig.json"),
    ];

    for (const candidate of candidates) {
      if (candidate === baselinePath) return true;
      try {
        if (configExtendsRepositoryBaseline(candidate, visited)) return true;
      } catch {
        // Try the next TypeScript-supported relative config resolution candidate.
      }
    }
  }
  return false;
}

const configs = findTsconfigs(repositoryRoot).sort();
const failures: string[] = [];

if (!configs.includes(baselinePath)) {
  failures.push("Missing repository baseline tsconfig.base.json.");
}

const parseHost: ts.ParseConfigFileHost = {
  ...ts.sys,
  onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
    failures.push(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
  },
};

for (const configPath of configs) {
  const relativePath = path.relative(repositoryRoot, configPath);
  if (configPath !== baselinePath && !configExtendsRepositoryBaseline(configPath)) {
    failures.push(`${relativePath}: must extend the repository tsconfig.base.json baseline.`);
  }

  const parsed = ts.getParsedCommandLineOfConfigFile(configPath, {}, parseHost);
  if (!parsed) {
    failures.push(`${relativePath}: TypeScript could not resolve this configuration.`);
    continue;
  }

  for (const option of requiredBooleanOptions) {
    if (parsed.options[option] !== true) {
      failures.push(`${relativePath}: compilerOptions.${option} must remain true.`);
    }
  }

  if (
    parsed.options.target === undefined ||
    parsed.options.target < ts.ScriptTarget.ES2022
  ) {
    failures.push(`${relativePath}: compilerOptions.target must be ES2022 or newer.`);
  }
}

if (failures.length > 0) {
  process.stderr.write(
    `TypeScript repository policy failed:\n${failures.map((failure) => `- ${failure}`).join("\n")}\n`,
  );
  process.exitCode = 1;
} else {
  process.stdout.write(
    `TypeScript repository policy passed: ${configs.length} configuration(s) inherit the strict baseline.\n`,
  );
}
