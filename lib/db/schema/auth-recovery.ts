import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, primaryKey, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

import { opaqueAccountRecoveryStatusEnum } from "./enums.js";

export const opaqueAccountRecovery = pgTable(
  "OpaqueAccountRecovery",
  {
    id: uuid("id").notNull(),
    userId: uuid("userId").notNull(),
    credentialVersion: integer("credentialVersion").notNull(),
    status: opaqueAccountRecoveryStatusEnum("status").default("PENDING_EMAIL").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, precision: 3 }).notNull(),
    emailVerifiedAt: timestamp("emailVerifiedAt", { withTimezone: true, precision: 3 }),
    factorVerifiedAt: timestamp("factorVerifiedAt", { withTimezone: true, precision: 3 }),
    completedAt: timestamp("completedAt", { withTimezone: true, precision: 3 }),
    revokedAt: timestamp("revokedAt", { withTimezone: true, precision: 3 }),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, precision: 3 }).notNull(),
  },
  (table) => [
    primaryKey({ name: "OpaqueAccountRecovery_pkey", columns: [table.id] }),
    uniqueIndex("OpaqueAccountRecovery_userId_id_key").on(table.userId, table.id),
    index("OpaqueAccountRecovery_expiresAt_status_idx").on(table.expiresAt, table.status),
    index("OpaqueAccountRecovery_userId_status_expiresAt_idx").on(table.userId, table.status, table.expiresAt),
    uniqueIndex("OpaqueAccountRecovery_one_active_per_user_idx")
      .on(table.userId)
      .where(sql`${table.status} IN ('PENDING_EMAIL'::"OpaqueAccountRecoveryStatus", 'EMAIL_VERIFIED'::"OpaqueAccountRecoveryStatus", 'FACTOR_VERIFIED'::"OpaqueAccountRecoveryStatus", 'CREDENTIAL_PREPARED'::"OpaqueAccountRecoveryStatus")`),
    check("OpaqueAccountRecovery_credentialVersion_check", sql`${table.credentialVersion} >= 0`),
  ],
);

export const opaqueAccountRecoveryToken = pgTable(
  "OpaqueAccountRecoveryToken",
  {
    id: uuid("id").notNull(),
    recoveryId: uuid("recoveryId").notNull(),
    tokenHash: varchar("tokenHash", { length: 64 }).notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, precision: 3 }).notNull(),
    consumedAt: timestamp("consumedAt", { withTimezone: true, precision: 3 }),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => [
    primaryKey({ name: "OpaqueAccountRecoveryToken_pkey", columns: [table.id] }),
    uniqueIndex("OpaqueAccountRecoveryToken_recoveryId_key").on(table.recoveryId),
    uniqueIndex("OpaqueAccountRecoveryToken_tokenHash_key").on(table.tokenHash),
    index("OpaqueAccountRecoveryToken_expiresAt_consumedAt_idx").on(table.expiresAt, table.consumedAt),
    check("OpaqueAccountRecoveryToken_tokenHash_format_check", sql`${table.tokenHash}::text ~ '^[0-9a-f]{64}$'::text`),
  ],
);

export const opaqueRecoveryCode = pgTable(
  "OpaqueRecoveryCode",
  {
    id: uuid("id").notNull(),
    userId: uuid("userId").notNull(),
    credentialVersion: integer("credentialVersion").notNull(),
    codeHash: varchar("codeHash", { length: 64 }).notNull(),
    consumedAt: timestamp("consumedAt", { withTimezone: true, precision: 3 }),
    revokedAt: timestamp("revokedAt", { withTimezone: true, precision: 3 }),
    consumedByRecoveryId: uuid("consumedByRecoveryId"),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => [
    primaryKey({ name: "OpaqueRecoveryCode_pkey", columns: [table.id] }),
    uniqueIndex("OpaqueRecoveryCode_codeHash_key").on(table.codeHash),
    index("OpaqueRecoveryCode_consumedByRecoveryId_idx").on(table.consumedByRecoveryId),
    index("OpaqueRecoveryCode_userId_credentialVersion_consumedAt_revokedA").on(
      table.userId,
      table.credentialVersion,
      table.consumedAt,
      table.revokedAt,
    ),
    check("OpaqueRecoveryCode_codeHash_format_check", sql`${table.codeHash}::text ~ '^[0-9a-f]{64}$'::text`),
    check("OpaqueRecoveryCode_credentialVersion_check", sql`${table.credentialVersion} >= 0`),
  ],
);

export const opaqueRecoveryRegistrationChallenge = pgTable(
  "OpaqueRecoveryRegistrationChallenge",
  {
    id: uuid("id").notNull(),
    userId: uuid("userId").notNull(),
    recoveryId: uuid("recoveryId").notNull(),
    credentialVersion: integer("credentialVersion").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, precision: 3 }).notNull(),
    consumedAt: timestamp("consumedAt", { withTimezone: true, precision: 3 }),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => [
    primaryKey({ name: "OpaqueRecoveryRegistrationChallenge_pkey", columns: [table.id] }),
    uniqueIndex("OpaqueRecoveryRegistrationChallenge_one_pending_per_recovery_id")
      .on(table.recoveryId)
      .where(sql`${table.consumedAt} IS NULL`),
    index("OpaqueRecoveryRegistrationChallenge_expiresAt_consumedAt_idx").on(table.expiresAt, table.consumedAt),
    index("OpaqueRecoveryRegistrationChallenge_recoveryId_expiresAt_idx").on(table.recoveryId, table.expiresAt),
    index("OpaqueRecoveryRegistrationChallenge_userId_expiresAt_idx").on(table.userId, table.expiresAt),
    check(
      "OpaqueRecoveryRegistrationChallenge_credentialVersion_check",
      sql`${table.credentialVersion} >= 0`,
    ),
  ],
);
