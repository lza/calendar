import test from "node:test";
import assert from "node:assert/strict";
import * as opaque from "@serenity-kit/opaque";

const userIdentifier = "opaque-poc-user-0001";
const identifiers = {
  client: userIdentifier,
  server: "carve-time-calendar-poc",
};

function decodeSessionKey(value) {
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (typeof value !== "string") {
    throw new TypeError("Unexpected OPAQUE sessionKey representation");
  }
  // @serenity-kit/opaque serializes keys as URL-safe Base64.
  return Buffer.from(value, "base64url");
}

test("OPAQUE registration and login derive the same 64-byte session key", async () => {
  await opaque.ready;

  const serverSetup = opaque.server.createSetup();
  const pinnedServerPublicKey = opaque.server.getPublicKey(serverSetup);
  assert.ok(typeof pinnedServerPublicKey === "string" && pinnedServerPublicKey.length > 0);

  const password = "Poc-only-password-!2026";

  const { clientRegistrationState, registrationRequest } =
    opaque.client.startRegistration({ password });

  const { registrationResponse } = opaque.server.createRegistrationResponse({
    serverSetup,
    userIdentifier,
    registrationRequest,
  });

  const { registrationRecord, serverStaticPublicKey: registrationServerKey } =
    opaque.client.finishRegistration({
      clientRegistrationState,
      registrationResponse,
      password,
      identifiers,
    });

  assert.equal(registrationServerKey, pinnedServerPublicKey);
  assert.ok(typeof registrationRecord === "string" && registrationRecord.length > 0);

  const { clientLoginState, startLoginRequest } =
    opaque.client.startLogin({ password });

  const { loginResponse, serverLoginState } = opaque.server.startLogin({
    serverSetup,
    userIdentifier,
    registrationRecord,
    startLoginRequest,
    identifiers,
  });

  const clientResult = opaque.client.finishLogin({
    clientLoginState,
    loginResponse,
    password,
    identifiers,
  });

  assert.ok(clientResult, "client should authenticate the server and finish OPAQUE");
  assert.equal(clientResult.serverStaticPublicKey, pinnedServerPublicKey);

  const serverResult = opaque.server.finishLogin({
    finishLoginRequest: clientResult.finishLoginRequest,
    serverLoginState,
  });

  const clientKey = decodeSessionKey(clientResult.sessionKey);
  const serverKey = decodeSessionKey(serverResult.sessionKey);

  // The pinned @serenity-kit/opaque version returns a 64-byte session key.
  assert.equal(clientKey.length, 64);
  assert.deepEqual(clientKey, serverKey);
});

test("wrong password is rejected by the OPAQUE client finish step", async () => {
  await opaque.ready;

  const serverSetup = opaque.server.createSetup();
  const password = "Poc-only-password-!2026";
  const { clientRegistrationState, registrationRequest } =
    opaque.client.startRegistration({ password });
  const { registrationResponse } = opaque.server.createRegistrationResponse({
    serverSetup,
    userIdentifier,
    registrationRequest,
  });
  const { registrationRecord } = opaque.client.finishRegistration({
    clientRegistrationState,
    registrationResponse,
    password,
    identifiers,
  });

  const { clientLoginState, startLoginRequest } =
    opaque.client.startLogin({ password: "wrong-password" });
  const { loginResponse } = opaque.server.startLogin({
    serverSetup,
    userIdentifier,
    registrationRecord,
    startLoginRequest,
    identifiers,
  });

  const clientResult = opaque.client.finishLogin({
    clientLoginState,
    loginResponse,
    password: "wrong-password",
    identifiers,
  });

  // The library signals an invalid password with a falsy result (undefined in
  // the currently pinned package version); do not depend on null specifically.
  assert.ok(!clientResult, "wrong password must not produce a successful login result");
});
