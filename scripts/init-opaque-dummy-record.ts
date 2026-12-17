import { randomBytes, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import * as opaque from "@serenity-kit/opaque";
import { getKeyProvider } from "../lib/security/key-provider-factory";
import { withOpaqueServer } from "../lib/security/opaque-server";
import { getKeyFileSha256, replaceKeyFileAtomically } from "../lib/security/atomic-key-file";

const DUMMY_KEY_ID = "opaque-ristretto255-dummy-v1";
const DUMMY_ALGORITHM = "OPAQUE_RISTRETTO255_DUMMY_RECORD_V1";
const DUMMY_USER_IDENTIFIER = "carve-time:opaque-dummy-user:v1";
export const OPAQUE_IDENTIFIERS = {
  client: "calendar.carve-time-client-v1",
  server: "calendar.carve-time",
} as const;

const keyFileSchema = z.object({
  version: z.literal(1),
  activeKekId: z.string().min(1).max(80),
  keys: z.array(z.object({
    keyId: z.string().min(1).max(80),
    purpose: z.enum(["KEK", "OPAQUE_SERVER_SETUP", "OPAQUE_DUMMY_RECORD", "SERVER_SIGNING"]),
    algorithm: z.string().min(1).max(80),
    material: z.string().min(1),
  }).strict()).min(1),
}).strict();

function sha256(value: Uint8Array) {
  return createHash("sha256").update(value).digest("hex");
}

async function main() {
  const keyPath = process.env.AUTH_KEY_FILE;
  if (!keyPath) throw new Error("AUTH_KEY_FILE must point to the existing protected authentication key file.");

  const provider = await getKeyProvider();
  const existingKeys = await provider.listKeys();
  if (existingKeys.some((key) => key.purpose === "OPAQUE_DUMMY_RECORD" || key.keyId === DUMMY_KEY_ID)) {
    throw new Error("An OPAQUE dummy credential record already exists. Refusing to replace it.");
  }
  const setupKey = await provider.getKey("OPAQUE_SERVER_SETUP", "opaque-ristretto255-v1");
  setupKey.material.fill(0);

  await opaque.ready;
  const passwordBytes = randomBytes(32);
  let password = passwordBytes.toString("base64url");
  try {
    const { clientRegistrationState, registrationRequest } =
      opaque.client.startRegistration({ password });
    const { registrationResponse } = await withOpaqueServer((server, serverSetup) =>
      server.createRegistrationResponse({
        serverSetup,
        userIdentifier: DUMMY_USER_IDENTIFIER,
        registrationRequest,
      }),
    );
    if (typeof registrationResponse !== "string" || registrationResponse.length > 8192) {
      throw new Error("OPAQUE returned an invalid dummy registration response");
    }
    const { registrationRecord } = opaque.client.finishRegistration({
      clientRegistrationState,
      registrationResponse,
      password,
      identifiers: OPAQUE_IDENTIFIERS,
    });
    if (typeof registrationRecord !== "string" ||
        registrationRecord.length < 1 ||
        registrationRecord.length > 32768 ||
        !/^[A-Za-z0-9_-]+$/.test(registrationRecord)) {
      throw new Error("OPAQUE returned an invalid dummy registration record");
    }

    const currentBytes = await readFile(keyPath);
    try {
      const expectedSha256 = sha256(currentBytes);
      if (expectedSha256 !== await getKeyFileSha256(keyPath)) {
        throw new Error("Authentication key file changed while it was being read; retry after inspection.");
      }
      const parsed = keyFileSchema.safeParse(JSON.parse(currentBytes.toString("utf8")));
      if (!parsed.success) throw new Error("Authentication key file format is invalid.");
      if (parsed.data.keys.some((key) => key.purpose === "OPAQUE_DUMMY_RECORD" || key.keyId === DUMMY_KEY_ID)) {
        throw new Error("An OPAQUE dummy credential key already exists; refusing to overwrite it.");
      }
      parsed.data.keys.push({
        keyId: DUMMY_KEY_ID,
        purpose: "OPAQUE_DUMMY_RECORD",
        algorithm: DUMMY_ALGORITHM,
        material: Buffer.from(registrationRecord, "utf8").toString("base64"),
      });
      const result = await replaceKeyFileAtomically(keyPath, {
        expectedSha256,
        content: JSON.stringify(parsed.data, null, 2) + "\n",
      });
      console.log(`Initialized the fixed Ristretto255 OPAQUE dummy record (sha256=${result.sha256}).`);
      console.log("Back up the updated key file securely, then run pnpm auth:keys:register and pnpm auth:keys:audit.");
    } finally {
      currentBytes.fill(0);
    }
  } finally {
    passwordBytes.fill(0);
    password = "";
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown OPAQUE dummy record initialization error";
  console.error(`OPAQUE dummy record initialization failed: ${message}`);
  process.exitCode = 1;
});
