import { access, readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

const ignoredDirs = new Set([".git", "node_modules", ".next", "coverage", "dist", "build", ".turbo"]);
const markdown = new Set();
async function walk(dir) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!ignoredDirs.has(entry.name)) await walk(path.join(dir, entry.name));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) {
      markdown.add(path.join(dir, entry.name).replaceAll("\\", "/"));
    }
  }
}
await walk("docs");
for (const file of ["README.md", "AGENTS.md", "PRODUCT_ANALYSIS.md"]) {
  try { await access(file); markdown.add(file); } catch {}
}

const forbidden = [
  { label: "Prisma CLI migration command", pattern: /\bprisma\s+(?:migrate|db\s+push|generate)\b/i },
  { label: "Prisma runtime client construction", pattern: /new\s+PrismaClient\s*\(/ },
  { label: "Prisma schema as current authority", pattern: /Prisma\s+(?:is|remains)\s+(?:the\s+)?(?:current\s+)?(?:schema|migration)\s+authority/i },
  { label: "Prisma relation runtime directive", pattern: /relationMode\s*=\s*["']prisma["']/i },
  { label: "automatic OCI release on tag", pattern: /(?:version\s*)?tag\s*(?:push|推送)\s*(?:时|后)?\s*(?:自动)?(?:发布|推送)\s*(?:GHCR|OCI|镜像)/i },
];
const governanceLedgers = new Set(["docs/PROJECT-EXECUTION-STATUS.md"]);
const canonical = [
  "docs/architecture/PLATFORM-ARCHITECTURE-STANDARDS.md",
  "docs/architecture/PLATFORM-DECISION-REGISTER.md",
  "docs/architecture/document-authority-and-conflict-resolution.md",
  "docs/architecture/database-and-api-contract-standard.md",
  "docs/architecture/global-engineering-quality-standard.md",
  "docs/architecture/development-and-delivery-governance.md",
  "docs/architecture/monorepo-testing-strategy.md",
  "docs/architecture/postgresql-database-development-standard.md",
  "docs/architecture/serverless-deployment-architecture.md",
  "docs/architecture/serverless-runtime-hard-requirements.md",
  "docs/architecture/sso-authorization-architecture-v1.md",
  "docs/architecture/sso-resource-manifest-rbac.md",
  "docs/architecture/unified-authorization-audit-execution.md",
  "docs/DATA-GROWTH-AND-RETRIEVAL-ARCHITECTURE.md",
  "docs/security/audit-ledger-architecture.md",
];
const errors = [];
const contents = new Map();
for (const file of [...markdown].sort()) {
  const content = await readFile(file, "utf8");
  contents.set(file, content);
  const historical = /HISTORICAL\s*\/\s*SUPERSEDED|历史快照，不作为当前实施依据/i.test(content.slice(0, 1800));
  if (!historical && !governanceLedgers.has(file)) {
    for (const rule of forbidden) {
      if (rule.label === "automatic OCI release on tag") {
        const positive = content.split("\n").some(line => rule.pattern.test(line) && !/(?:不得|不因|禁止|不会|不允许)/.test(line));
        if (positive) errors.push(file + ": obsolete executable/current-authority instruction detected: " + rule.label);
      } else if (rule.pattern.test(content)) {
        errors.push(file + ": obsolete executable/current-authority instruction detected: " + rule.label);
      }
    }
  }
  if (canonical.includes(file)) {
    if (/^>\s*状态：.*Draft/im.test(content.slice(0, 1800))) errors.push(file + ": canonical document still declares Draft status");
    if (!/^>\s*(?:状态：|\*\*强制架构约束|本登记册)/m.test(content.slice(0, 1200))) {
      errors.push(file + ": canonical document lacks an explicit authority/status declaration near the top");
    }
  }
}
function stripCodeFences(source) {
  return source.split("\n").filter(line => !/^\s*(?:\x60{3,}|~{3,})/.test(line)).join("\n");
}
for (const [file, original] of contents) {
  const source = stripCodeFences(original);
  const linkPattern = /!?\[[^\]]*\]\((<[^>]+>|[^)]+)\)/g;
  for (const match of source.matchAll(linkPattern)) {
    let target = match[1].trim().replace(/^<|>$/g, "");
    if (!target || /^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(target) || target.startsWith("#")) continue;
    if (/[{}$]/.test(target)) continue;
    target = decodeURIComponent(target.split("#")[0].split("?")[0]);
    if (!target) continue;
    const resolved = target.startsWith("/") ? path.resolve(target.slice(1)) : path.resolve(path.dirname(file), target);
    try { await stat(resolved); }
    catch { errors.push(file + ": broken local Markdown link target " + target); }
  }
}
if (errors.length) {
  process.stderr.write(errors.map(x => "ERROR: " + x).join("\n") + "\n");
  process.exitCode = 1;
} else {
  process.stdout.write("Document governance passed: " + markdown.size + " Markdown files scanned; canonical authority declarations, obsolete instructions, and local link targets are consistent.\n");
}
