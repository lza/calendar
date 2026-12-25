import { sql } from "drizzle-orm";
import {
  customType,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

import { authChallengeStatusEnum, authDeviceStatusEnum, authSchemeEnum, userRoleEnum } from "./enums.js";

export const user = pgTable(
  "User",
  {
    id: uuid("id").notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, precision: 3 }).notNull(),
    email: varchar("email", { length: 254 }),
    passwordHash: text("passwordHash"),
    role: userRoleEnum("role").default("USER").notNull(),
    nickname: varchar("nickname", { length: 40 }).default("用户").notNull(),
    avatarData: bytea("avatarData"),
    avatarMimeType: varchar("avatarMimeType", { length: 50 }),
    avatarUpdatedAt: timestamp("avatarUpdatedAt", { withTimezone: true, precision: 3 }),
    passwordResetRequestedAt: timestamp("passwordResetRequestedAt", { withTimezone: true, precision: 3 }),
  },
  (table) => [
    primaryKey({ name: "User_pkey", columns: [table.id] }),
    uniqueIndex("User_email_key").on(table.email),
  ],
);

export const userCredential = pgTable(
  "UserCredential",
  {
    id: uuid("id").notNull(),
    userId: uuid("userId").notNull(),
    authScheme: authSchemeEnum("authScheme").default("LEGACY_SCRYPT").notNull(),
    opaqueRecord: bytea("opaqueRecord"),
    opaqueKeyId: varchar("opaqueKeyId", { length: 80 }),
    credentialVersion: integer("credentialVersion").default(0).notNull(),
    migratedAt: timestamp("migratedAt", { withTimezone: true, precision: 3 }),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, precision: 3 }).notNull(),
  },
  (table) => [
    primaryKey({ name: "UserCredential_pkey", columns: [table.id] }),
    uniqueIndex("UserCredential_userId_key").on(table.userId),
    index("UserCredential_authScheme_updatedAt_idx").on(table.authScheme, table.updatedAt),
    check(
      "UserCredential_opaqueRecord_keyId_consistent",
      sql`(${table.opaqueRecord} IS NULL AND ${table.opaqueKeyId} IS NULL) OR (${table.opaqueRecord} IS NOT NULL AND ${table.opaqueKeyId} IS NOT NULL)`,
    ),
  ],
);

export const authDevice = pgTable(
  "AuthDevice",
  {
    id: uuid("id").notNull(),
    userId: uuid("userId").notNull(),
    publicKeySpki: bytea("publicKeySpki").notNull(),
    algorithm: varchar("algorithm", { length: 40 }).default("ECDSA_P256_SHA256").notNull(),
    status: authDeviceStatusEnum("status").default("ACTIVE").notNull(),
    credentialVersion: integer("credentialVersion").default(0).notNull(),
    label: varchar("label", { length: 100 }),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
    lastSeenAt: timestamp("lastSeenAt", { withTimezone: true, precision: 3 }),
    revokedAt: timestamp("revokedAt", { withTimezone: true, precision: 3 }),
  },
  (table) => [
    primaryKey({ name: "AuthDevice_pkey", columns: [table.id] }),
    uniqueIndex("AuthDevice_userId_id_key").on(table.userId, table.id),
    index("AuthDevice_userId_status_createdAt_idx").on(table.userId, table.status, table.createdAt),
  ],
);

export const authSession = pgTable(
  "AuthSession",
  {
    id: uuid("id").notNull(),
    tokenHash: varchar("tokenHash", { length: 64 }).notNull(),
    userId: uuid("userId").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, precision: 3 }).notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
    deviceId: uuid("deviceId"),
    credentialVersion: integer("credentialVersion").default(0).notNull(),
    revokedAt: timestamp("revokedAt", { withTimezone: true, precision: 3 }),
    deviceOwnerId: uuid("deviceOwnerId"),
  },
  (table) => [
    primaryKey({ name: "AuthSession_pkey", columns: [table.id] }),
    uniqueIndex("AuthSession_tokenHash_key").on(table.tokenHash),
    uniqueIndex("AuthSession_userId_id_deviceId_key").on(table.userId, table.id, table.deviceId),
    index("AuthSession_userId_expiresAt_idx").on(table.userId, table.expiresAt),
    index("AuthSession_deviceId_revokedAt_idx").on(table.deviceId, table.revokedAt),
    check(
      "AuthSession_deviceOwner_matches_user_check",
      sql`(${table.deviceId} IS NULL AND ${table.deviceOwnerId} IS NULL) OR (${table.deviceId} IS NOT NULL AND ${table.deviceOwnerId} = ${table.userId})`,
    ),
  ],
);

export const deviceEnrollmentChallenge = pgTable(
  "DeviceEnrollmentChallenge",
  {
    id: uuid("id").notNull(),
    userId: uuid("userId").notNull(),
    sessionId: uuid("sessionId").notNull(),
    credentialVersion: integer("credentialVersion").notNull(),
    nonceHash: varchar("nonceHash", { length: 64 }).notNull(),
    status: authChallengeStatusEnum("status").default("PENDING").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, precision: 3 }).notNull(),
    consumedAt: timestamp("consumedAt", { withTimezone: true, precision: 3 }),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
    origin: varchar("origin", { length: 255 }).notNull(),
  },
  (table) => [
    primaryKey({ name: "DeviceEnrollmentChallenge_pkey", columns: [table.id] }),
    uniqueIndex("DeviceEnrollmentChallenge_nonceHash_key").on(table.nonceHash),
    uniqueIndex("DeviceEnrollmentChallenge_one_pending_per_session_key")
      .on(table.sessionId)
      .where(sql`${table.status} = 'PENDING'::"AuthChallengeStatus"`),
    index("DeviceEnrollmentChallenge_userId_status_expiresAt_idx").on(table.userId, table.status, table.expiresAt),
    index("DeviceEnrollmentChallenge_sessionId_status_expiresAt_idx").on(table.sessionId, table.status, table.expiresAt),
    index("DeviceEnrollmentChallenge_expiresAt_idx").on(table.expiresAt),
    check(
      "DeviceEnrollmentChallenge_consumedAt_matches_status",
      sql`(${table.status} = 'CONSUMED'::"AuthChallengeStatus") = (${table.consumedAt} IS NOT NULL)`,
    ),
    check("DeviceEnrollmentChallenge_credentialVersion_nonnegative", sql`${table.credentialVersion} >= 0`),
    check("DeviceEnrollmentChallenge_nonceHash_sha256_hex", sql`${table.nonceHash}::text ~ '^[0-9a-f]{64}$'::text`),
    check("DeviceEnrollmentChallenge_origin_format", sql`${table.origin}::text ~ '^https?://[^/]+$'::text`),
  ],
);
