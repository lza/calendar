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
  return Buffer.from(value, "base64url");
}

test("OPAQUE registration and login derive the same 32-byte session key", async () => {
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

  assert.equal(clientKey.length, 32);
  assert.deepEqual(clientKey, serverKey);
});

test("wrong password produces a client message that the server rejects", async () => {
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
    password: "wrong-password",
    identifiers,
  });

  assert.ok(clientResult, "client may produce a KE3 for the attempted password");
  assert.throws(() => opaque.server.finishLogin({
    finishLoginRequest: clientResult.finishLoginRequest,
    serverLoginState,
  }));
});
