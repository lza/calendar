import { sql } from "drizzle-orm";
import { bigint, customType, index, integer, jsonb, pgTable, primaryKey, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { authChallengeStatusEnum, secureChannelStatusEnum } from "./enums.js";
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export const recoveryChallenge = pgTable("RecoveryChallenge", {
  id: uuid("id").notNull(),
  userId: uuid("userId").notNull(),
  sessionId: uuid("sessionId").notNull(),
  deviceId: uuid("deviceId").notNull(),
  nonceHash: varchar("nonceHash", { length: 64 }).notNull(),
  purpose: varchar("purpose", { length: 40 }).default("DEVICE_RECOVERY").notNull(),
  status: authChallengeStatusEnum("status").default("PENDING").notNull(),
  expiresAt: timestamp("expiresAt", { withTimezone: true, precision: 3 }).notNull(),
  consumedAt: timestamp("consumedAt", { withTimezone: true, precision: 3 }),
  createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  primaryKey({ name: "RecoveryChallenge_pkey", columns: [table.id] }),
  uniqueIndex("RecoveryChallenge_nonceHash_key").on(table.nonceHash),
  index("RecoveryChallenge_sessionId_status_expiresAt_idx").on(table.sessionId, table.status, table.expiresAt),
  index("RecoveryChallenge_deviceId_status_expiresAt_idx").on(table.deviceId, table.status, table.expiresAt),
  index("RecoveryChallenge_expiresAt_idx").on(table.expiresAt),
]);

export const secureChannel = pgTable("SecureChannel", {
  id: uuid("id").notNull(),
  userId: uuid("userId").notNull(),
  sessionId: uuid("sessionId").notNull(),
  deviceId: uuid("deviceId").notNull(),
  keyVersion: varchar("keyVersion", { length: 80 }).notNull(),
  wrappedTrafficKeys: bytea("wrappedTrafficKeys").notNull(),
  noncePrefixClient: bytea("noncePrefixClient").notNull(),
  noncePrefixServer: bytea("noncePrefixServer").notNull(),
  status: secureChannelStatusEnum("status").default("ACTIVE").notNull(),
  policyVersion: integer("policyVersion").default(1).notNull(),
  requestCount: bigint("requestCount", { mode: "bigint" }).default(0n).notNull(),
  bytesClientToServer: bigint("bytesClientToServer", { mode: "bigint" }).default(0n).notNull(),
  bytesServerToClient: bigint("bytesServerToClient", { mode: "bigint" }).default(0n).notNull(),
  lastActivityAt: timestamp("lastActivityAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  expiresAt: timestamp("expiresAt", { withTimezone: true, precision: 3 }).notNull(),
  revokedAt: timestamp("revokedAt", { withTimezone: true, precision: 3 }),
  createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  primaryKey({ name: "SecureChannel_pkey", columns: [table.id] }),
  index("SecureChannel_sessionId_status_expiresAt_idx").on(table.sessionId, table.status, table.expiresAt),
  index("SecureChannel_deviceId_status_expiresAt_idx").on(table.deviceId, table.status, table.expiresAt),
  index("SecureChannel_userId_status_expiresAt_idx").on(table.userId, table.status, table.expiresAt),
]);

export const authAuditEvent = pgTable("AuthAuditEvent", {
  id: uuid("id").notNull(),
  userId: uuid("userId"),
  sessionId: uuid("sessionId"),
  deviceId: uuid("deviceId"),
  eventType: varchar("eventType", { length: 80 }).notNull(),
  result: varchar("result", { length: 24 }).notNull(),
  metadata: jsonb("metadata"),
  createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  primaryKey({ name: "AuthAuditEvent_pkey", columns: [table.id] }),
  index("AuthAuditEvent_userId_createdAt_idx").on(table.userId, table.createdAt),
  index("AuthAuditEvent_eventType_createdAt_idx").on(table.eventType, table.createdAt),
]);

export const authRateLimit = pgTable("AuthRateLimit", {
  key: varchar("key", { length: 64 }).notNull(),
  count: integer("count").default(1).notNull(),
  windowStartedAt: timestamp("windowStartedAt", { withTimezone: true, precision: 3 }).notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  primaryKey({ name: "AuthRateLimit_pkey", columns: [table.key] }),
  index("AuthRateLimit_updatedAt_idx").on(table.updatedAt),
]);
