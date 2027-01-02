import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";

const ignored = new Set(["node_modules", ".next", "dist", "build", "coverage"]);
const networkCalls = new Set([
  "fetch", "fetchWithTimeout", "sendMail", "sendMailWithRetry",
  "sendPasswordResetEmail", "sendEmail", "request",
]);
const transactionCalls = new Set(["transaction", "withTransaction", "runInTransaction"]);

function callName(expression) {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  if (ts.isElementAccessExpression(expression) && expression.argumentExpression && ts.isStringLiteral(expression.argumentExpression)) {
    return expression.argumentExpression.text;
  }
  return "";
}

export function findNetworkCallsInsideTransactions(sourceText, fileName = "source.ts") {
  const source = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true,
    /\.(?:js|jsx|mjs|cjs)$/.test(fileName) ? ts.ScriptKind.JS : fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const findings = [];
  function inspectCallback(callback) {
    const body = ts.isArrowFunction(callback) || ts.isFunctionExpression(callback) ? callback.body : undefined;
    if (!body) return;
    function visit(node) {
      if (ts.isCallExpression(node)) {
        const name = callName(node.expression);
        const property = ts.isPropertyAccessExpression(node.expression) ? node.expression : undefined;
        const isNetwork = networkCalls.has(name) ||
          (property && ["http", "https", "axios"].includes(property.expression.getText(source)) && ["request", "get", "post", "put", "patch", "delete"].includes(name));
        if (isNetwork) {
          const position = source.getLineAndCharacterOfPosition(node.getStart(source));
          findings.push({ file: fileName, line: position.line + 1, call: node.expression.getText(source) });
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(body);
  }
  function visit(node) {
    if (ts.isCallExpression(node) && transactionCalls.has(callName(node.expression))) {
      for (const argument of node.arguments) inspectCallback(argument);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return findings;
}

async function walk(directory) {
  const found = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!ignored.has(entry.name)) found.push(...await walk(absolute));
    } else if (entry.isFile() && /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(entry.name)) {
      found.push(absolute);
    }
  }
  return found;
}

if (process.argv.includes("--self-test")) {
  assert.equal(findNetworkCallsInsideTransactions("db.transaction(async (tx) => { await fetch('/outside'); });").length, 1);
  assert.equal(findNetworkCallsInsideTransactions("await fetch('/outside'); await db.transaction(async (tx) => { await tx.insert(table); });").length, 0);
  assert.equal(findNetworkCallsInsideTransactions("db.transaction(async (tx) => { await mailer.sendMail(message); });").length, 1);
  assert.equal(findNetworkCallsInsideTransactions("withTransaction(async () => { await https.request(options); });").length, 1);
}
const roots = ["app", "lib", "scripts"];
const files = [];
for (const root of roots) {
  try { files.push(...await walk(root)); } catch {}
}
const findings = [];
for (const file of files) {
  if (file.endsWith("check-transaction-network-boundary.mjs")) continue;
  const source = await readFile(file, "utf8");
  findings.push(...findNetworkCallsInsideTransactions(source, file.replaceAll("\\", "/")));
}
if (findings.length) {
  for (const finding of findings) console.error("ERROR: " + finding.file + ":" + finding.line + " external network call inside transaction: " + finding.call);
  process.exitCode = 1;
} else {
  console.log("Transaction network boundary passed: no recognized direct HTTP/SMTP/network calls inside database transaction callbacks.");
}
