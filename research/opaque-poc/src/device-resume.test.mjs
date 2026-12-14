import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

test("P-256 ephemeral ECDH produces the same shared secret on both sides", async () => {
  const subtle = webcrypto.subtle;
  const client = await subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const server = await subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );

  const clientPublic = await subtle.exportKey("raw", client.publicKey);
  const serverPublic = await subtle.exportKey("raw", server.publicKey);
  const importedClientPublic = await subtle.importKey(
    "raw",
    clientPublic,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const importedServerPublic = await subtle.importKey(
    "raw",
    serverPublic,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );

  const [clientSecret, serverSecret] = await Promise.all([
    subtle.deriveBits({ name: "ECDH", public: importedServerPublic }, client.privateKey, 256),
    subtle.deriveBits({ name: "ECDH", public: importedClientPublic }, server.privateKey, 256),
  ]);

  assert.deepEqual(new Uint8Array(clientSecret), new Uint8Array(serverSecret));
});
