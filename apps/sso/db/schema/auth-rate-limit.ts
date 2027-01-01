import { sql } from "drizzle-orm";
import { index, integer, pgTable, primaryKey, timestamp, varchar } from "drizzle-orm/pg-core";

export const authRateLimit = pgTable("AuthRateLimit", {
  key: varchar("key", { length: 64 }).notNull(),
  count: integer("count").default(1).notNull(),
  windowStartedAt: timestamp("windowStartedAt", { withTimezone: true, precision: 3 }).notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (table) => [
  primaryKey({ name: "AuthRateLimit_pkey", columns: [table.key] }),
  index("AuthRateLimit_updatedAt_idx").on(table.updatedAt),
]);
