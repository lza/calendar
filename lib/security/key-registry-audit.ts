import type { KeyDescriptor, KeyPurpose } from "./key-provider";

export type KeyRegistryRecord = {
  id: string;
  purpose: KeyPurpose;
  status: "PREPARED" | "ACTIVE" | "RETIRING" | "RETIRED";
  algorithm: string;
};

export type KeyRegistryFinding = {
  severity: "ERROR";
  code:
    | "DUPLICATE_FILE_KEY_ID"
    | "MISSING_REGISTRY_RECORD"
    | "REGISTRY_PURPOSE_MISMATCH"
    | "REGISTRY_ALGORITHM_MISMATCH"
    | "RETIRED_KEY_STILL_IN_FILE"
    | "MISSING_KEY_MATERIAL"
    | "ACTIVE_KEK_MISMATCH"
    | "ACTIVE_KEK_NOT_REGISTERED"
    | "AMBIGUOUS_ACTIVE_KEY"
    | "NON_KEK_ACTIVE_KEY_NOT_REGISTERED";
  keyId: string;
  message: string;
};

/**
 * Read-only comparison of the protected key-file inventory and database
 * lifecycle metadata. It never changes either source and never handles
 * key material bytes.
 */
export function auditKeyRegistry(input: {
  fileKeys: KeyDescriptor[];
  activeKekId: string;
  registry: KeyRegistryRecord[];
}): KeyRegistryFinding[] {
  const findings: KeyRegistryFinding[] = [];
  const fileByCompositeId = new Map<string, KeyDescriptor>();
  const fileById = new Map<string, KeyDescriptor>();
  const registryById = new Map(input.registry.map((record) => [record.id, record]));

  for (const key of input.fileKeys) {
    const compositeId = `${key.purpose}:${key.keyId}`;
    if (fileByCompositeId.has(compositeId)) {
      findings.push({
        severity: "ERROR",
        code: "DUPLICATE_FILE_KEY_ID",
        keyId: key.keyId,
        message: `Key file contains duplicate ${key.purpose} key id ${key.keyId}.`,
      });
    }
    fileByCompositeId.set(compositeId, key);
    const sameId = fileById.get(key.keyId);
    if (sameId && sameId.purpose !== key.purpose) {
      findings.push({
        severity: "ERROR",
        code: "DUPLICATE_FILE_KEY_ID",
        keyId: key.keyId,
        message: `Key id ${key.keyId} is reused across purposes; database IDs are globally unique.`,
      });
    } else {
      fileById.set(key.keyId, key);
    }

    const record = registryById.get(key.keyId);
    if (!record) {
      findings.push({
        severity: "ERROR",
        code: "MISSING_REGISTRY_RECORD",
        keyId: key.keyId,
        message: `Key file entry ${key.purpose}:${key.keyId} has no database registry record.`,
      });
      continue;
    }
    if (record.purpose !== key.purpose) {
      findings.push({
        severity: "ERROR",
        code: "REGISTRY_PURPOSE_MISMATCH",
        keyId: key.keyId,
        message: `Database purpose for key ${key.keyId} does not match the key file.`,
      });
    }
    if (record.algorithm !== key.algorithm) {
      findings.push({
        severity: "ERROR",
        code: "REGISTRY_ALGORITHM_MISMATCH",
        keyId: key.keyId,
        message: `Database algorithm for key ${key.keyId} does not match the key file.`,
      });
    }
    if (record.status === "RETIRED") {
      findings.push({
        severity: "ERROR",
        code: "RETIRED_KEY_STILL_IN_FILE",
        keyId: key.keyId,
        message: `Retired key ${key.keyId} is still present in the active key file.`,
      });
    }
  }

  for (const record of input.registry) {
    const fileKey = fileById.get(record.id);
    if (!fileKey && record.status !== "RETIRED") {
      findings.push({
        severity: "ERROR",
        code: "MISSING_KEY_MATERIAL",
        keyId: record.id,
        message: `Database key ${record.id} is ${record.status} but its material is absent from the key file.`,
      });
    }
    if (record.purpose === "KEK" && record.status === "ACTIVE" && record.id !== input.activeKekId) {
      findings.push({
        severity: "ERROR",
        code: "ACTIVE_KEK_MISMATCH",
        keyId: record.id,
        message: `Database marks KEK ${record.id} ACTIVE but the key file selects ${input.activeKekId}.`,
      });
    }
  }

  const nonKekPurposes: KeyPurpose[] = ["OPAQUE_SERVER_SETUP", "OPAQUE_DUMMY_RECORD", "SERVER_SIGNING"];
  for (const purpose of nonKekPurposes) {
    const purposeKeys = input.fileKeys.filter((key) => key.purpose === purpose);
    if (purposeKeys.length > 1) {
      findings.push({
        severity: "ERROR",
        code: "AMBIGUOUS_ACTIVE_KEY",
        keyId: purposeKeys.map((key) => key.keyId).join(","),
        message: `The key file contains multiple ${purpose} versions but does not define an active-key selector for this purpose.`,
      });
    } else if (purposeKeys.length === 1) {
      const configuredKey = purposeKeys[0];
      if (!configuredKey) continue;
      const activeRecord = input.registry.find(
        (record) => record.id === configuredKey.keyId && record.purpose === purpose && record.status === "ACTIVE",
      );
      if (!activeRecord) {
        findings.push({
          severity: "ERROR",
          code: "NON_KEK_ACTIVE_KEY_NOT_REGISTERED",
          keyId: configuredKey.keyId,
          message: `The configured ${purpose} key ${configuredKey.keyId} is not registered as ACTIVE.`,
        });
      }
    }
  }

  const activeKekRecord = input.registry.find(
    (record) => record.id === input.activeKekId && record.purpose === "KEK" && record.status === "ACTIVE",
  );
  if (!activeKekRecord) {
    findings.push({
      severity: "ERROR",
      code: "ACTIVE_KEK_NOT_REGISTERED",
      keyId: input.activeKekId,
      message: `Active file KEK ${input.activeKekId} is not registered as ACTIVE in the database.`,
    });
  }

  return findings;
}
