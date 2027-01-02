import assert from "node:assert/strict";
import { test } from "node:test";
import { auditKeyRegistry, type KeyRegistryRecord } from "../lib/security/key-registry-audit";
import type { KeyDescriptor } from "../lib/security/key-provider";

const fileKeys: KeyDescriptor[] = [
  { keyId: "kek-v1", purpose: "KEK", algorithm: "AES-256-GCM" },
  { keyId: "kek-v2", purpose: "KEK", algorithm: "AES-256-GCM" },
  { keyId: "server-signing-v1", purpose: "SERVER_SIGNING", algorithm: "ECDSA_P256_PEM" },
];

const registry: KeyRegistryRecord[] = [
  { id: "kek-v1", purpose: "KEK", status: "RETIRING", algorithm: "AES-256-GCM" },
  { id: "kek-v2", purpose: "KEK", status: "ACTIVE", algorithm: "AES-256-GCM" },
  { id: "server-signing-v1", purpose: "SERVER_SIGNING", status: "ACTIVE", algorithm: "ECDSA_P256_PEM" },
];

test("key registry audit accepts a consistent KEK rotation inventory", () => {
  assert.deepEqual(auditKeyRegistry({ fileKeys, activeKekId: "kek-v2", registry }), []);
});

test("key registry audit accepts a separately registered OPAQUE dummy record", () => {
  const dummyKey: KeyDescriptor = {
    keyId: "opaque-ristretto255-dummy-v1",
    purpose: "OPAQUE_DUMMY_RECORD",
    algorithm: "OPAQUE_RISTRETTO255_DUMMY_RECORD_V1",
  };
  const dummyRecord: KeyRegistryRecord = {
    id: dummyKey.keyId,
    purpose: dummyKey.purpose,
    status: "ACTIVE",
    algorithm: dummyKey.algorithm,
  };
  assert.deepEqual(auditKeyRegistry({
    fileKeys: [...fileKeys, dummyKey],
    activeKekId: "kek-v2",
    registry: [...registry, dummyRecord],
  }), []);
});

test("key registry audit reports key-file entries without database metadata", () => {
  const findings = auditKeyRegistry({
    fileKeys: [...fileKeys, { keyId: "orphan-key", purpose: "KEK", algorithm: "AES-256-GCM" }],
    activeKekId: "kek-v2",
    registry,
  });
  assert.ok(findings.some((finding) => finding.code === "MISSING_REGISTRY_RECORD" && finding.keyId === "orphan-key"));
});

test("key registry audit rejects active metadata whose key material is missing", () => {
  const findings = auditKeyRegistry({
    fileKeys: fileKeys.filter((key) => key.keyId !== "server-signing-v1"),
    activeKekId: "kek-v2",
    registry,
  });
  assert.ok(findings.some((finding) => finding.code === "MISSING_KEY_MATERIAL" && finding.keyId === "server-signing-v1"));
});

test("key registry audit rejects retired key material that remains in the file", () => {
  const retired = registry.map((record) => record.id === "kek-v1" ? { ...record, status: "RETIRED" as const } : record);
  const findings = auditKeyRegistry({ fileKeys, activeKekId: "kek-v2", registry: retired });
  assert.ok(findings.some((finding) => finding.code === "RETIRED_KEY_STILL_IN_FILE" && finding.keyId === "kek-v1"));
});

test("key registry audit rejects multiple non-KEK versions without an active selector", () => {
  const extraKey = { keyId: "server-signing-v2", purpose: "SERVER_SIGNING" as const, algorithm: "ECDSA_P256_PEM" };
  const findings = auditKeyRegistry({
    fileKeys: [...fileKeys, extraKey],
    activeKekId: "kek-v2",
    registry: [...registry, {
      id: "server-signing-v2",
      purpose: "SERVER_SIGNING",
      status: "RETIRING",
      algorithm: "ECDSA_P256_PEM",
    }],
  });
  assert.ok(findings.some((finding) => finding.code === "AMBIGUOUS_ACTIVE_KEY"));
});

test("key registry audit requires the configured non-KEK key to be ACTIVE", () => {
  const changed = registry.map((record) => record.id === "server-signing-v1"
    ? { ...record, status: "RETIRING" as const }
    : record);
  const findings = auditKeyRegistry({
    fileKeys,
    activeKekId: "kek-v2",
    registry: changed,
  });
  assert.ok(findings.some((finding) => finding.code === "NON_KEK_ACTIVE_KEY_NOT_REGISTERED"));
});

test("key registry audit rejects an active KEK mismatch", () => {
  const findings = auditKeyRegistry({
    fileKeys,
    activeKekId: "kek-v2",
    registry: registry.map((record) => record.id === "kek-v1" ? { ...record, status: "ACTIVE" as const } : record),
  });
  assert.ok(findings.some((finding) => finding.code === "ACTIVE_KEK_MISMATCH"));
});

test("key registry audit rejects a purpose mismatch", () => {
  const changed = registry.map((record) => record.id === "server-signing-v1"
    ? { ...record, purpose: "OPAQUE_SERVER_SETUP" as const }
    : record);
  const findings = auditKeyRegistry({
    fileKeys,
    activeKekId: "kek-v2",
    registry: changed,
  });
  assert.ok(findings.some((finding) => finding.code === "REGISTRY_PURPOSE_MISMATCH"));
});

test("key registry audit rejects purpose and algorithm mismatches", () => {
  const changed = registry.map((record) => record.id === "server-signing-v1"
    ? { ...record, algorithm: "RSA_PEM" }
    : record);
  const findings = auditKeyRegistry({
    fileKeys,
    activeKekId: "kek-v2",
    registry: changed,
  });
  assert.ok(findings.some((finding) => finding.code === "REGISTRY_ALGORITHM_MISMATCH"));
});

test("key registry audit accepts a PREPARED KEK alongside the active KEK", () => {
  const preparedKey = { keyId: "kek-v3", purpose: "KEK" as const, algorithm: "AES-256-GCM" };
  const preparedRecord: KeyRegistryRecord = {
    id: "kek-v3",
    purpose: "KEK",
    status: "PREPARED",
    algorithm: "AES-256-GCM",
  };
  assert.deepEqual(auditKeyRegistry({
    fileKeys: [...fileKeys, preparedKey],
    activeKekId: "kek-v2",
    registry: [...registry, preparedRecord],
  }), []);
});

test("key registry audit rejects PREPARED metadata when its key material is missing", () => {
  const findings = auditKeyRegistry({
    fileKeys,
    activeKekId: "kek-v2",
    registry: [...registry, {
      id: "kek-v3",
      purpose: "KEK",
      status: "PREPARED",
      algorithm: "AES-256-GCM",
    }],
  });
  assert.ok(findings.some((finding) => finding.code === "MISSING_KEY_MATERIAL" && finding.keyId === "kek-v3"));
});

test("key registry audit never treats a PREPARED KEK as the active selector", () => {
  const preparedKey = { keyId: "kek-v3", purpose: "KEK" as const, algorithm: "AES-256-GCM" };
  const findings = auditKeyRegistry({
    fileKeys: [...fileKeys, preparedKey],
    activeKekId: "kek-v3",
    registry: [...registry, {
      id: "kek-v3",
      purpose: "KEK",
      status: "PREPARED",
      algorithm: "AES-256-GCM",
    }],
  });
  assert.ok(findings.some((finding) => finding.code === "ACTIVE_KEK_NOT_REGISTERED" && finding.keyId === "kek-v3"));
});
