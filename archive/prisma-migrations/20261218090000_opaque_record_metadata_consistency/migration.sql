-- Keep the OPAQUE registration record and its suite/key identifier in lockstep.
ALTER TABLE "UserCredential"
ADD CONSTRAINT "UserCredential_opaqueRecord_keyId_consistent"
CHECK (
  ("opaqueRecord" IS NULL AND "opaqueKeyId" IS NULL)
  OR
  ("opaqueRecord" IS NOT NULL AND "opaqueKeyId" IS NOT NULL)
);
