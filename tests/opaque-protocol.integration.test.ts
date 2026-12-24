import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import * as opaque from "@serenity-kit/opaque";
import {
  OPAQUE_DUMMY_USER_IDENTIFIER,
  OPAQUE_IDENTIFIERS,
  OPAQUE_KEY_STRETCHING,
} from "../lib/security/opaque-identifiers";

test("Ristretto255 OPAQUE client and server derive the same session key", async () => {
  await opaque.ready;
  const serverSetup = opaque.server.createSetup();
  const userIdentifier = randomUUID();
  const password = randomBytes(24).toString("base64url");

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
    identifiers: OPAQUE_IDENTIFIERS,
    keyStretching: OPAQUE_KEY_STRETCHING,
  });

  const { clientLoginState, startLoginRequest } =
    opaque.client.startLogin({ password });
  const { loginResponse, serverLoginState } = opaque.server.startLogin({
    serverSetup,
    userIdentifier,
    registrationRecord,
    startLoginRequest,
    identifiers: OPAQUE_IDENTIFIERS,
  });
  const clientResult = opaque.client.finishLogin({
    clientLoginState,
    loginResponse,
    password,
    identifiers: OPAQUE_IDENTIFIERS,
    keyStretching: OPAQUE_KEY_STRETCHING,
  });
  assert.ok(clientResult);
  const serverResult = opaque.server.finishLogin({
    finishLoginRequest: clientResult.finishLoginRequest,
    serverLoginState,
  });
  assert.equal(clientResult.sessionKey, serverResult.sessionKey);
});

test("Ristretto255 dummy credential rejects an arbitrary user's password", async () => {
  await opaque.ready;
  const serverSetup = opaque.server.createSetup();
  const dummyPassword = randomBytes(32).toString("base64url");
  const attemptedPassword = randomBytes(32).toString("base64url");

  const { clientRegistrationState, registrationRequest } =
    opaque.client.startRegistration({ password: dummyPassword });
  const { registrationResponse } = opaque.server.createRegistrationResponse({
    serverSetup,
    userIdentifier: OPAQUE_DUMMY_USER_IDENTIFIER,
    registrationRequest,
  });
  const { registrationRecord } = opaque.client.finishRegistration({
    clientRegistrationState,
    registrationResponse,
    password: dummyPassword,
    identifiers: OPAQUE_IDENTIFIERS,
    keyStretching: OPAQUE_KEY_STRETCHING,
  });

  const { clientLoginState, startLoginRequest } =
    opaque.client.startLogin({ password: attemptedPassword });
  const { loginResponse } = opaque.server.startLogin({
    serverSetup,
    userIdentifier: OPAQUE_DUMMY_USER_IDENTIFIER,
    registrationRecord,
    startLoginRequest,
    identifiers: OPAQUE_IDENTIFIERS,
  });
  const clientResult = opaque.client.finishLogin({
    clientLoginState,
    loginResponse,
    password: attemptedPassword,
    identifiers: OPAQUE_IDENTIFIERS,
    keyStretching: OPAQUE_KEY_STRETCHING,
  });
  assert.ok(!clientResult, "an unrelated password must not produce a client login result");
});

test("Ristretto255 OPAQUE client rejects an incorrect password for a real credential", async () => {
  await opaque.ready;
  const serverSetup = opaque.server.createSetup();
  const userIdentifier = randomUUID();
  const password = randomBytes(24).toString("base64url");
  const incorrectPassword = randomBytes(24).toString("base64url");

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
    identifiers: OPAQUE_IDENTIFIERS,
    keyStretching: OPAQUE_KEY_STRETCHING,
  });

  const { clientLoginState, startLoginRequest } =
    opaque.client.startLogin({ password: incorrectPassword });
  const { loginResponse } = opaque.server.startLogin({
    serverSetup,
    userIdentifier,
    registrationRecord,
    startLoginRequest,
    identifiers: OPAQUE_IDENTIFIERS,
  });
  const clientResult = opaque.client.finishLogin({
    clientLoginState,
    loginResponse,
    password: incorrectPassword,
    identifiers: OPAQUE_IDENTIFIERS,
    keyStretching: OPAQUE_KEY_STRETCHING,
  });

  assert.equal(clientResult, undefined, "an incorrect password must not produce a client login result");
});

test("Ristretto255 OPAQUE server rejects a tampered client finish message", async () => {
  await opaque.ready;
  const serverSetup = opaque.server.createSetup();
  const userIdentifier = randomUUID();
  const password = randomBytes(24).toString("base64url");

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
    identifiers: OPAQUE_IDENTIFIERS,
    keyStretching: OPAQUE_KEY_STRETCHING,
  });

  const { clientLoginState, startLoginRequest } = opaque.client.startLogin({ password });
  const { loginResponse, serverLoginState } = opaque.server.startLogin({
    serverSetup,
    userIdentifier,
    registrationRecord,
    startLoginRequest,
    identifiers: OPAQUE_IDENTIFIERS,
  });
  const clientResult = opaque.client.finishLogin({
    clientLoginState,
    loginResponse,
    password,
    identifiers: OPAQUE_IDENTIFIERS,
    keyStretching: OPAQUE_KEY_STRETCHING,
  });
  assert.ok(clientResult);

  const tampered = Buffer.from(clientResult.finishLoginRequest, "base64url");
  const tamperedFirstByte = tampered.at(0);
  if (tamperedFirstByte === undefined) throw new Error("Expected OPAQUE finish message bytes");
  tampered[0] = tamperedFirstByte ^ 0xff;
  const tamperedFinishRequest = tampered.toString("base64url");
  tampered.fill(0);

  assert.throws(() => opaque.server.finishLogin({
    finishLoginRequest: tamperedFinishRequest,
    serverLoginState,
  }));
});

