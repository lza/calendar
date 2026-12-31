import { db as testDb } from "../lib/db/client";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { test } from "node:test";
import { db } from "../lib/db/client";
import { authSession, opaqueLoginState, user, userCredential } from "../lib/db/schema";
import * as opaque from "@serenity-kit/opaque";
import { createUserWithCredential, deleteUserFixtures } from "./helpers/delete-user-fixtures";
import { completeOpaqueLogin } from "../lib/security/opaque-login";
import { consumeOpaqueLoginState, persistOpaqueLoginState } from "../lib/security/opaque-login-state";
import { OPAQUE_IDENTIFIERS, OPAQUE_KEY_STRETCHING } from "../lib/security/opaque-identifiers";
import { persistOpaqueAuthSession } from "../lib/session";

const databaseUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
const canUseFileKeyProvider = typeof process.geteuid === "function" && process.geteuid() !== 0;

type ProtocolFixture = {
  registrationRecord: string;
  serverLoginState: string;
  finishLoginRequest: string;
};

async function createProtocolFixture(userIdentifier: string): Promise<ProtocolFixture> {
  const serverSetup = opaque.server.createSetup();
  const password = randomBytes(24).toString("base64url");
  const { clientRegistrationState, registrationRequest } = opaque.client.startRegistration({ password });
  const { registrationResponse } = opaque.server.createRegistrationResponse({
    serverSetup, userIdentifier, registrationRequest,
  });
  const { registrationRecord } = opaque.client.finishRegistration({
    clientRegistrationState, registrationResponse, password,
    identifiers: OPAQUE_IDENTIFIERS, keyStretching: OPAQUE_KEY_STRETCHING,
  });
  const { clientLoginState, startLoginRequest } = opaque.client.startLogin({ password });
  const { loginResponse, serverLoginState } = opaque.server.startLogin({
    serverSetup, userIdentifier, registrationRecord, startLoginRequest, identifiers: OPAQUE_IDENTIFIERS,
  });
  const clientResult = opaque.client.finishLogin({
    clientLoginState, loginResponse, password,
    identifiers: OPAQUE_IDENTIFIERS, keyStretching: OPAQUE_KEY_STRETCHING,
  });
  assert.ok(clientResult);
  return { registrationRecord, serverLoginState, finishLoginRequest: clientResult.finishLoginRequest };
}

test("OPAQUE login completion consumes challenges once and persists sessions only after protocol and version checks", {
  skip: !databaseUrl || !canUseFileKeyProvider, timeout: 60_000,
}, async () => {
  if (!databaseUrl) return;
  await opaque.ready;

  const previousKeyFile = process.env.AUTH_KEY_FILE;
  const keyDirectory = await mkdtemp(path.join(await realpath(tmpdir()), "carve-opaque-login-"));
  const keyFile = path.join(keyDirectory, "auth-keys.json");
  const userIds: string[] = [];

  const createUser = async (fixture: ProtocolFixture, userId: string) => {
    userIds.push(userId);
    await createUserWithCredential(testDb, {
      id: userId, email: `${userId}@opaque-login-test.invalid`, updatedAt: new Date(),
    }, {
      authScheme: "OPAQUE", opaqueRecord: Buffer.from(fixture.registrationRecord, "utf8"),
      opaqueKeyId: "opaque-ristretto255-v1", credentialVersion: 7,
    });
    return userId;
  };

  const createChallenge = async (userId: string, serverLoginState: string, credentialVersion = 7) => {
    const persisted = await persistOpaqueLoginState(db, {
      userId, expectedCredentialVersion: credentialVersion, expectedOpaqueKeyId: "opaque-ristretto255-v1",
      serverLoginState: JSON.stringify({ version: 1, credentialVersion, serverLoginState }),
    });
    return persisted.id;
  };

  const sessionWriter = (userId: string, expectedCredentialVersion: number) => async () => {
    const [expiry] = await db.select({
      expiresAt: sql<Date>`clock_timestamp() + INTERVAL '60 seconds'`,
    }).from(user).where(eq(user.id, userId));
    if (!expiry) throw new Error("Unable to calculate test session expiry");
    await persistOpaqueAuthSession(db, {
      userId, expectedCredentialVersion, tokenHash: randomBytes(32).toString("hex"),
      expiresAt: new Date(expiry.expiresAt as unknown as string),
    });
  };

  try {
    await writeFile(keyFile, JSON.stringify({
      version: 1, activeKekId: "opaque-login-test-kek",
      keys: [{
        keyId: "opaque-login-test-kek", purpose: "KEK", algorithm: "AES-256-GCM",
        material: randomBytes(32).toString("base64"),
      }],
    }), { mode: 0o600 });
    process.env.AUTH_KEY_FILE = keyFile;

    const validUserId = randomUUID();
    const validFixture = await createProtocolFixture(validUserId);
    await createUser(validFixture, validUserId);
    const validChallengeId = await createChallenge(validUserId, validFixture.serverLoginState);
    await completeOpaqueLogin({
      userId: validUserId, challengeId: validChallengeId, credentialVersion: 7,
      finishLoginRequest: validFixture.finishLoginRequest,
    }, {
      consumeState: (input) => consumeOpaqueLoginState(db, input),
      finishLogin: async (input) => opaque.server.finishLogin(input),
      createSession: sessionWriter(validUserId, 7),
    });
    assert.equal((await db.select().from(authSession).where(eq(authSession.userId, validUserId))).length, 1);

    const concurrentUserId = randomUUID();
    const concurrentFixture = await createProtocolFixture(concurrentUserId);
    await createUser(concurrentFixture, concurrentUserId);
    const concurrentChallengeId = await createChallenge(concurrentUserId, concurrentFixture.serverLoginState);
    const dependencies = {
      consumeState: (input: { id: string; userId: string }) => consumeOpaqueLoginState(db, input),
      finishLogin: async (input: { finishLoginRequest: string; serverLoginState: string }) =>
        opaque.server.finishLogin(input),
      createSession: sessionWriter(concurrentUserId, 7),
    };
    const concurrentResults = await Promise.allSettled([1, 2].map(() => completeOpaqueLogin({
      userId: concurrentUserId, challengeId: concurrentChallengeId, credentialVersion: 7,
      finishLoginRequest: concurrentFixture.finishLoginRequest,
    }, dependencies)));
    assert.equal(concurrentResults.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal((await db.select().from(authSession).where(eq(authSession.userId, concurrentUserId))).length, 1);

    const staleUserId = randomUUID();
    const staleFixture = await createProtocolFixture(staleUserId);
    await createUser(staleFixture, staleUserId);
    const staleChallengeId = await createChallenge(staleUserId, staleFixture.serverLoginState);
    await db.update(userCredential).set({ credentialVersion: 8 }).where(eq(userCredential.userId, staleUserId));
    await assert.rejects(() => completeOpaqueLogin({
      userId: staleUserId, challengeId: staleChallengeId, credentialVersion: 8,
      finishLoginRequest: staleFixture.finishLoginRequest,
    }, {
      consumeState: (input) => consumeOpaqueLoginState(db, input),
      finishLogin: async (input) => opaque.server.finishLogin(input),
      createSession: sessionWriter(staleUserId, 8),
    }), (error: unknown) => error instanceof Error && error.message === "OPAQUE_CREDENTIAL_CHANGED");
    const [staleChallenge] = await db.select({ consumedAt: opaqueLoginState.consumedAt })
      .from(opaqueLoginState).where(eq(opaqueLoginState.id, staleChallengeId));
    assert.ok(staleChallenge?.consumedAt);
    assert.equal((await db.select().from(authSession).where(eq(authSession.userId, staleUserId))).length, 0);

    const invalidUserId = randomUUID();
    const invalidFixture = await createProtocolFixture(invalidUserId);
    await createUser(invalidFixture, invalidUserId);
    const invalidChallengeId = await createChallenge(invalidUserId, invalidFixture.serverLoginState);
    const tampered = Buffer.from(invalidFixture.finishLoginRequest, "base64url");
    const tamperedFirstByte = tampered.at(0);
    if (tamperedFirstByte === undefined) throw new Error("Expected OPAQUE finish message bytes");
    tampered[0] = tamperedFirstByte ^ 0xff;
    const tamperedFinish = tampered.toString("base64url");
    tampered.fill(0);
    await assert.rejects(() => completeOpaqueLogin({
      userId: invalidUserId, challengeId: invalidChallengeId, credentialVersion: 7,
      finishLoginRequest: tamperedFinish,
    }, {
      consumeState: (input) => consumeOpaqueLoginState(db, input),
      finishLogin: async (input) => opaque.server.finishLogin(input),
      createSession: sessionWriter(invalidUserId, 7),
    }));
    assert.equal((await db.select().from(authSession).where(eq(authSession.userId, invalidUserId))).length, 0);

    const raceUserId = randomUUID();
    const raceFixture = await createProtocolFixture(raceUserId);
    await createUser(raceFixture, raceUserId);
    const raceChallengeId = await createChallenge(raceUserId, raceFixture.serverLoginState);
    await assert.rejects(() => completeOpaqueLogin({
      userId: raceUserId, challengeId: raceChallengeId, credentialVersion: 7,
      finishLoginRequest: raceFixture.finishLoginRequest,
    }, {
      consumeState: (input) => consumeOpaqueLoginState(db, input),
      finishLogin: async (input) => {
        const result = opaque.server.finishLogin(input);
        await db.update(userCredential).set({ credentialVersion: sql`${userCredential.credentialVersion} + 1` })
          .where(eq(userCredential.userId, raceUserId));
        return result;
      },
      createSession: sessionWriter(raceUserId, 7),
    }));
    assert.equal((await db.select().from(authSession).where(eq(authSession.userId, raceUserId))).length, 0);
  } finally {
    await deleteUserFixtures(testDb, userIds);
    if (previousKeyFile === undefined) delete process.env.AUTH_KEY_FILE;
    else process.env.AUTH_KEY_FILE = previousKeyFile;
    await rm(keyDirectory, { recursive: true, force: true });
  }
});
