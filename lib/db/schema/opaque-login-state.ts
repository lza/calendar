import { sql } from "drizzle-orm";
import { customType, index, integer, jsonb, pgTable, primaryKey, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export const opaqueLoginState = pgTable(
  "OpaqueLoginState",
  {
    id: uuid("id").notNull(),
    userId: uuid("userId").notNull(),
    wrappedDek: jsonb("wrappedDek").notNull(),
    nonce: bytea("nonce").notNull(),
    ciphertext: bytea("ciphertext").notNull(),
    authTag: bytea("authTag").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, precision: 3 }).notNull(),
    consumedAt: timestamp("consumedAt", { withTimezone: true, precision: 3 }),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => [
    primaryKey({ name: "OpaqueLoginState_pkey", columns: [table.id] }),
    index("OpaqueLoginState_expiresAt_consumedAt_idx").on(table.expiresAt, table.consumedAt),
    uniqueIndex("OpaqueLoginState_one_pending_per_user_idx")
      .on(table.userId)
      .where(sql`${table.consumedAt} IS NULL`),
    index("OpaqueLoginState_userId_expiresAt_idx").on(table.userId, table.expiresAt),
  ],
);

export const opaqueRegistrationChallenge = pgTable(
  "OpaqueRegistrationChallenge",
  {
    id: uuid("id").notNull(),
    userId: uuid("userId").notNull(),
    credentialVersion: integer("credentialVersion").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, precision: 3 }).notNull(),
    consumedAt: timestamp("consumedAt", { withTimezone: true, precision: 3 }),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => [
    primaryKey({ name: "OpaqueRegistrationChallenge_pkey", columns: [table.id] }),
    index("OpaqueRegistrationChallenge_expiresAt_consumedAt_idx").on(table.expiresAt, table.consumedAt),
    uniqueIndex("OpaqueRegistrationChallenge_one_pending_per_user_idx")
      .on(table.userId)
      .where(sql`${table.consumedAt} IS NULL`),
    index("OpaqueRegistrationChallenge_userId_expiresAt_idx").on(table.userId, table.expiresAt),
  ],
);
