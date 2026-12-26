import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, primaryKey, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

export const passwordResetEmailControl = pgTable(
  "PasswordResetEmailControl",
  {
    id: integer("id").default(1).notNull(),
    budgetWindowStartedAt: timestamp("budgetWindowStartedAt", { withTimezone: true, precision: 3 }).default(sql`clock_timestamp()`).notNull(),
    budgetCount: integer("budgetCount").default(0).notNull(),
    consecutiveFailures: integer("consecutiveFailures").default(0).notNull(),
    circuitOpenedUntil: timestamp("circuitOpenedUntil", { withTimezone: true, precision: 3 }),
    probeLeaseUntil: timestamp("probeLeaseUntil", { withTimezone: true, precision: 3 }),
    generation: integer("generation").default(0).notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, precision: 3 }).default(sql`clock_timestamp()`).notNull(),
  },
  (table) => [
    primaryKey({ name: "PasswordResetEmailControl_pkey", columns: [table.id] }),
    check("PasswordResetEmailControl_budget_count_check", sql`${table.budgetCount} >= 0`),
    check("PasswordResetEmailControl_failures_check", sql`${table.consecutiveFailures} >= 0`),
    check("PasswordResetEmailControl_generation_check", sql`${table.generation} >= 0`),
    check("PasswordResetEmailControl_singleton_id_check", sql`${table.id} = 1`),
  ],
);

export const passwordResetToken = pgTable(
  "PasswordResetToken",
  {
    id: uuid("id").notNull(),
    tokenHash: varchar("tokenHash", { length: 64 }).notNull(),
    userId: uuid("userId").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true, precision: 3 }).notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => [
    primaryKey({ name: "PasswordResetToken_pkey", columns: [table.id] }),
    uniqueIndex("PasswordResetToken_tokenHash_key").on(table.tokenHash),
    index("PasswordResetToken_userId_expiresAt_idx").on(table.userId, table.expiresAt),
  ],
);
