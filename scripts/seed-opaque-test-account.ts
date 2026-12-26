import { randomBytes, randomUUID } from "node:crypto";
import "dotenv/config";
import * as opaque from "@serenity-kit/opaque";
import { z } from "zod";
import { db, pool } from "../lib/db/client";
import { user, userCredential } from "../lib/db/schema";
import { eq } from "drizzle-orm";
import { withOpaqueServer } from "../lib/security/opaque-server";
import { validateDatabaseTarget } from "../lib/database-target";
import {
  OPAQUE_IDENTIFIERS,
  OPAQUE_KEY_STRETCHING,
} from "../lib/security/opaque-identifiers";

function assertIsolatedTestDatabase() {
  const target = validateDatabaseTarget(process.env, "deploy");
  if (target.environment !== "test") {
    throw new Error("Refusing to continue: the OPAQUE fixture requires DATABASE_ENVIRONMENT=test.");
  }
  const configuredUrl = process.env.DATABASE_URL;
  const expectedUrl = process.env.AUTH_PERSISTENCE_TEST_DATABASE_URL;
  if (!configuredUrl || !expectedUrl || configuredUrl !== expectedUrl) {
    throw new Error("Refusing to continue: DATABASE_URL must exactly equal AUTH_PERSISTENCE_TEST_DATABASE_URL.");
  }
  const parsed = new URL(configuredUrl);
  if (
    parsed.protocol !== "postgresql:" &&
    parsed.protocol !== "postgres:"
  ) {
    throw new Error("Refusing to continue: the OPAQUE fixture requires PostgreSQL.");
  }
  if (decodeURIComponent(parsed.pathname.replace(/^\//, "")) !== "calendar_auth_test") {
    throw new Error("Refusing to continue: the database name must be exactly calendar_auth_test.");
  }
  if (!["localhost", "127.0.0.1", "::1"].includes(parsed.hostname)) {
    throw new Error("Refusing to continue: the test database must be local.");
  }
  if (!process.env.AUTH_KEY_FILE) {
    throw new Error("AUTH_KEY_FILE must point to the existing local authentication key file.");
  }
}

async function main() {
  assertIsolatedTestDatabase();
  await opaque.ready;

  const externalEmailOptIn = process.env.OPAQUE_TEST_ALLOW_EXTERNAL_EMAIL;
  if (externalEmailOptIn !== undefined && externalEmailOptIn !== "true" && externalEmailOptIn !== "false") {
    throw new Error("OPAQUE_TEST_ALLOW_EXTERNAL_EMAIL must be exactly true or false.");
  }
  const allowExternalEmail = externalEmailOptIn === "true";
  const configuredEmail = process.env.OPAQUE_TEST_EMAIL?.trim();
  if (allowExternalEmail && !configuredEmail) {
    throw new Error("OPAQUE_TEST_EMAIL must be explicitly set when external-email opt-in is enabled.");
  }
  const email = (configuredEmail || `opaque-browser-${randomUUID()}@example.invalid`).toLowerCase();
  const emailValidation = z.email().safeParse(email);
  if (!emailValidation.success || email.length > 254) {
    throw new Error("OPAQUE_TEST_EMAIL must be a valid email address no longer than 254 characters.");
  }
  if (!allowExternalEmail && !email.endsWith("@example.invalid")) {
    throw new Error(
      "External email addresses are disabled. Use an @example.invalid address or explicitly set OPAQUE_TEST_ALLOW_EXTERNAL_EMAIL=true for a local recovery test.",
    );
  }
  const passwordBytes = randomBytes(32);
  const password = process.env.OPAQUE_TEST_PASSWORD ?? passwordBytes.toString("base64url");
  if (password.length < 16 || password.length > 256) {
    passwordBytes.fill(0);
    throw new Error("OPAQUE_TEST_PASSWORD must contain between 16 and 256 characters.");
  }

  try {
    const existing = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    if (existing.length > 0) {
      throw new Error("The requested OPAQUE test email already exists; refusing to modify or reuse it.");
    }

    const userId = randomUUID();
    const registration = opaque.client.startRegistration({ password });
    const response = await withOpaqueServer((server, serverSetup) =>
      server.createRegistrationResponse({
        serverSetup,
        userIdentifier: userId,
        registrationRequest: registration.registrationRequest,
      }),
    );
    if (
      typeof response.registrationResponse !== "string" ||
      response.registrationResponse.length < 1 ||
      response.registrationResponse.length > 8192
    ) {
      throw new Error("OPAQUE returned an invalid registration response.");
    }
    const { registrationRecord } = opaque.client.finishRegistration({
      clientRegistrationState: registration.clientRegistrationState,
      registrationResponse: response.registrationResponse,
      password,
      identifiers: OPAQUE_IDENTIFIERS,
      keyStretching: OPAQUE_KEY_STRETCHING,
    });
    if (
      typeof registrationRecord !== "string" ||
      registrationRecord.length < 1 ||
      registrationRecord.length > 32768 ||
      !/^[A-Za-z0-9_-]+$/.test(registrationRecord)
    ) {
      throw new Error("OPAQUE returned an invalid registration record.");
    }

    await db.transaction(async (tx) => {
      await tx.insert(user).values({
        id: userId,
        email,
        nickname: "OPAQUE 隔离测试账号",
        updatedAt: new Date(),
      });
      await tx.insert(userCredential).values({
        id: randomUUID(),
        userId,
        authScheme: "OPAQUE",
        opaqueRecord: Buffer.from(registrationRecord, "utf8"),
        opaqueKeyId: "opaque-ristretto255-v1",
        credentialVersion: 1,
        updatedAt: new Date(),
      });
    });

    console.log("Created a dedicated OPAQUE test account in calendar_auth_test.");
    console.log(`Email: ${email}`);
    console.log(`Password: ${password}`);
    console.log("This fixture created a new account only; it did not modify existing users, scrypt hashes, sessions, or key files.");
    console.log("Store this password securely. The script does not save it to disk.");
  } finally {
    passwordBytes.fill(0);
    await pool.end();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown OPAQUE test fixture error";
  console.error(`OPAQUE test account preparation failed: ${message}`);
  process.exitCode = 1;
});
