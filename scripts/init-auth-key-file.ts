#!/usr/bin/env node
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { chmod, mkdir, open } from "node:fs/promises";
import path from "node:path";

const target = process.argv[2];
if (!target || !path.isAbsolute(target)) {
  console.error("Usage: pnpm auth:keys:init /absolute/path/to/keys.json");
  process.exit(2);
}
const directory = path.dirname(target);
await mkdir(directory, { recursive: true, mode: 0o700 });
await chmod(directory, 0o700);
const signingPair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const payload = {
  version: 1,
  activeKekId: "kek-v1",
  keys: [
    {
      keyId: "kek-v1",
      purpose: "KEK",
      algorithm: "AES-256-GCM",
      material: randomBytes(32).toString("base64"),
    },
    {
      keyId: "opaque-setup-v1",
      purpose: "OPAQUE_SERVER_SETUP",
      algorithm: "OPAQUE-SETUP-V1",
      material: randomBytes(32).toString("base64"),
    },
    {
      keyId: "server-signing-v1",
      purpose: "SERVER_SIGNING",
      algorithm: "ECDSA_P256_PEM",
      material: signingPair.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    },
  ],
};
const handle = await open(target, "wx", 0o600);
try {
  await handle.writeFile(JSON.stringify(payload, null, 2) + "\n", "utf8");
  await handle.sync();
} finally {
  await handle.close();
}
await chmod(target, 0o600);
console.log(`Created a new authentication key file at ${target}. Back it up securely before deploying; this command never overwrites an existing file.`);
