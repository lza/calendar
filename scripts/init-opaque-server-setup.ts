import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import * as opaque from "@serenity-kit/opaque";
import { getKeyProvider } from "../lib/security/key-provider-factory";
import { getKeyFileSha256, replaceKeyFileAtomically } from "../lib/security/atomic-key-file";

const SETUP_KEY_ID = "opaque-ristretto255-v1";
const SETUP_ALGORITHM = "OPAQUE_RISTRETTO255_SETUP_V1";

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

function printServerPublicKey(setup: string) {
  const serverPublicKey = opaque.server.getPublicKey(setup);
  if (
    typeof serverPublicKey !== "string" ||
    serverPublicKey.length < 40 ||
    serverPublicKey.length > 200 ||
    !/^[A-Za-z0-9_+/=-]+$/.test(serverPublicKey)
  ) {
    throw new Error("OPAQUE library returned an unexpected server static public key format.");
  }
  console.log("Set NEXT_PUBLIC_OPAQUE_SERVER_PUBLIC_KEY to this exact public value before building the browser bundle:");
  console.log(serverPublicKey);
}

async function main() {
  const keyPath = process.env.AUTH_KEY_FILE;
  if (!keyPath) throw new Error("AUTH_KEY_FILE must point to the existing protected authentication key file.");
  const provider = await getKeyProvider();
  const existingKeys = await provider.listKeys();
  if (existingKeys.some((key) => key.purpose === "OPAQUE_SERVER_SETUP")) {
    await opaque.ready;
    const existingSetupKey = await provider.getKey("OPAQUE_SERVER_SETUP", SETUP_KEY_ID);
    try {
      const existingSetup = existingSetupKey.material.toString("utf8");
      if (existingSetup.length !== 171) {
        throw new Error("Stored OPAQUE server setup has an invalid format.");
      }
      console.log("An existing OPAQUE server setup was found. It was not changed.");
      printServerPublicKey(existingSetup);
    } finally {
      existingSetupKey.material.fill(0);
    }
    return;
  }
  if (existingKeys.some((key) => key.purpose === "OPAQUE_DUMMY_RECORD")) {
    throw new Error("An OPAQUE dummy record exists without its server setup. Restore the matching setup from a protected backup; do not generate a replacement.");
  }

  await opaque.ready;
  const setup = opaque.server.createSetup();
  if (typeof setup !== "string" || setup.length !== 171) {
    throw new Error("OPAQUE library returned an unexpected server setup format; refusing to persist it.");
  }

  const currentBytes = await readFile(keyPath);
  try {
    const expectedSha256 = sha256(currentBytes);
    const independentlyReadSha256 = await getKeyFileSha256(keyPath);
    if (expectedSha256 !== independentlyReadSha256) {
      throw new Error("Authentication key file changed while it was being read; retry after inspection.");
    }

    const parsed = keyFileSchema.safeParse(JSON.parse(currentBytes.toString("utf8")));
    if (!parsed.success) throw new Error("Authentication key file format is invalid.");
    if (parsed.data.keys.some((key) => key.purpose === "OPAQUE_SERVER_SETUP" || key.keyId === SETUP_KEY_ID)) {
      throw new Error("An OPAQUE setup key or reserved key id already exists; refusing to overwrite it.");
    }

    parsed.data.keys.push({
      keyId: SETUP_KEY_ID,
      purpose: "OPAQUE_SERVER_SETUP",
      algorithm: SETUP_ALGORITHM,
      material: Buffer.from(setup, "utf8").toString("base64"),
    });
    const replacement = JSON.stringify(parsed.data, null, 2) + "\n";
    const result = await replaceKeyFileAtomically(keyPath, { expectedSha256, content: replacement });
    console.log(`Initialized the Ristretto255 OPAQUE server setup in the protected key file (sha256=${result.sha256}).`);
    console.log("Back up the updated key file securely, then run pnpm auth:keys:register to register metadata.");
    printServerPublicKey(setup);
  } finally {
    currentBytes.fill(0);
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown OPAQUE setup initialization error";
  console.error(`OPAQUE setup initialization failed: ${message}`);
  process.exitCode = 1;
});
