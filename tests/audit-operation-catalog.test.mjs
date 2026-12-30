import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const catalog = JSON.parse(await readFile(new URL("../config/audit-operation-catalog.json", import.meta.url), "utf8"));
const metadataContractSource = await readFile(new URL("../packages/sso-contracts/src/audit-metadata.ts", import.meta.url), "utf8");
const metadataEventTypes = new Set([...metadataContractSource.matchAll(/^\\s{2}([A-Z][A-Z0-9_]+): z\\./gm)].map((match) => match[1]));

test("audit operation catalog has stable unique keys and route-method pairs", () => {
  assert.equal(catalog.version, 1);
  assert.ok(catalog.entries.length > 0);
  assert.equal(new Set(catalog.entries.map((entry) => entry.operationKey)).size, catalog.entries.length);
  assert.equal(new Set(catalog.entries.map((entry) => `${entry.method} ${entry.route}`)).size, catalog.entries.length);
  for (const entry of catalog.entries) {
    assert.match(entry.operationKey, /^calendar\.[a-z0-9.]+$/);
    assert.equal(entry.auditRequired, true);
    assert.ok(["verified", "pending"].includes(entry.outcomeCoverageStatus));
    if (entry.outcomeCoverageStatus === "pending") assert.ok(entry.outcomeCoverageReason);
    assert.equal(typeof entry.operationKeyPersisted, "boolean");
    assert.ok(entry.area);
    assert.ok(entry.classification);
    assert.ok(["verified", "unverified"].includes(entry.implementationStatus));
    assert.ok(Array.isArray(entry.eventTypes));
    assert.ok(Array.isArray(entry.evidence));
    if (entry.implementationStatus === "verified") {
      assert.ok(entry.eventTypes.length > 0);
      assert.ok(entry.evidence.length > 0);
    } else {
      assert.ok(entry.reviewReason);
    }
  }
});

test("all cataloged Calendar API operations bind their operation key in production implementation evidence", async () => {
  assert.ok(catalog.entries.every((entry) => entry.implementationStatus === "verified"));
  assert.ok(catalog.entries.every((entry) => entry.operationKeyPersisted === true));
  for (const entry of catalog.entries) {
    const implementationEvidence = entry.evidence.filter((path) => !path.startsWith("tests/"));
    let found = false;
    for (const path of implementationEvidence) {
      const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
      if (source.includes(entry.operationKey)) found = true;
    }
    assert.equal(found, true, `${entry.operationKey} must appear in production evidence, not only tests`);
  }
});

test("sensitive Server Component reads are cataloged with audit evidence", () => {
  assert.ok(Array.isArray(catalog.serverComponentReads));
  assert.ok(catalog.serverComponentReads.length > 0);
  assert.ok(catalog.serverComponentReads.every((entry) => entry.auditRequired === true));
  assert.ok(catalog.serverComponentReads.every((entry) => entry.implementationStatus === "verified"));
  assert.ok(catalog.serverComponentReads.every((entry) => ["verified", "pending"].includes(entry.outcomeCoverageStatus)));
  assert.ok(catalog.serverComponentReads.every((entry) => entry.eventTypes.length > 0 && entry.evidence.includes(entry.page)));
});

test("every repository maintenance script has an explicit audit disposition", () => {
  assert.ok(Array.isArray(catalog.maintenanceScripts));
  assert.equal(new Set(catalog.maintenanceScripts.map((entry) => entry.script)).size, catalog.maintenanceScripts.length);
  const maintenanceKeys = catalog.maintenanceScripts.filter((entry) => entry.auditRequired).map((entry) => entry.operationKey);
  assert.equal(new Set(maintenanceKeys).size, maintenanceKeys.length);
  assert.ok(catalog.maintenanceScripts.length > 0);
  for (const entry of catalog.maintenanceScripts) {
    assert.equal(typeof entry.auditRequired, "boolean");
    assert.ok(entry.classification);
    assert.ok(entry.reason);
    if (entry.auditRequired) assert.match(entry.operationKey, /^[a-z][a-z0-9.]+$/);
  }
});


test("audit operation catalog event references resolve against the canonical shared metadata contract", () => {
  const referencedEvents = new Set([
    ...catalog.entries.flatMap((entry) => entry.eventTypes ?? []),
    ...catalog.serverComponentReads.flatMap((entry) => entry.eventTypes ?? []),
  ]);
  assert.ok(metadataEventTypes.size > 0);
  for (const eventType of referencedEvents) {
    assert.equal(metadataEventTypes.has(eventType), true, `${eventType} must exist in the canonical shared metadata contract`);
  }
});
