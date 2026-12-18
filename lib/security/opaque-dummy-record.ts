import { getKeyProvider } from "./key-provider-factory";

const DUMMY_RECORD_KEY_ID = "opaque-ristretto255-dummy-v1";
const DUMMY_RECORD_ALGORITHM = "OPAQUE_RISTRETTO255_DUMMY_RECORD_V1";

/**
 * Runs an operation with the fixed Ristretto255 dummy registration record.
 * The record is stored only in the protected key file and is never returned
 * from this helper or included in request/response data.
 */
export async function withOpaqueDummyRecord<T>(
  operation: (registrationRecord: string) => T | Promise<T>,
): Promise<T> {
  const provider = await getKeyProvider();
  const key = await provider.getKey("OPAQUE_DUMMY_RECORD", DUMMY_RECORD_KEY_ID);
  try {
    if (key.algorithm !== DUMMY_RECORD_ALGORITHM) {
      throw new Error("OPAQUE dummy credential record algorithm does not match the configured suite");
    }
    const record = key.material.toString("utf8");
    if (
      record.length < 1 ||
      record.length > 32768 ||
      !/^[A-Za-z0-9_-]+$/.test(record)
    ) {
      throw new Error("Stored OPAQUE dummy credential record is malformed");
    }
    return await operation(record);
  } finally {
    key.material.fill(0);
  }
}
