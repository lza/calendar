import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  primaryKey,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { authKeyPurposeEnum, authKeyRotationStatusEnum, authKeyStatusEnum } from "./enums.js";

export const opaqueServerKeyVersion = pgTable(
  "OpaqueServerKeyVersion",
  {
    id: varchar("id", { length: 80 }).notNull(),
    purpose: authKeyPurposeEnum("purpose").notNull(),
    status: authKeyStatusEnum("status").default("ACTIVE").notNull(),
    algorithm: varchar("algorithm", { length: 80 }).notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
    activatedAt: timestamp("activatedAt", { withTimezone: true, precision: 3 }),
    retiredAt: timestamp("retiredAt", { withTimezone: true, precision: 3 }),
  },
  (table) => [
    primaryKey({ name: "OpaqueServerKeyVersion_pkey", columns: [table.id] }),
    unique("OpaqueServerKeyVersion_id_purpose_key").on(table.id, table.purpose),
    uniqueIndex("OpaqueServerKeyVersion_one_active_per_purpose_key")
      .on(table.purpose)
      .where(sql`${table.status} = 'ACTIVE'::"AuthKeyStatus"`),
    index("OpaqueServerKeyVersion_purpose_status_idx").on(table.purpose, table.status),
  ],
);

export const authKeyRotation = pgTable(
  "AuthKeyRotation",
  {
    id: uuid("id").notNull(),
    oldKekId: varchar("oldKekId", { length: 80 }).notNull(),
    newKekId: varchar("newKekId", { length: 80 }).notNull(),
    status: authKeyRotationStatusEnum("status").default("PREPARING").notNull(),
    failureCode: varchar("failureCode", { length: 80 }),
    startedAt: timestamp("startedAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, precision: 3 }).notNull(),
    completedAt: timestamp("completedAt", { withTimezone: true, precision: 3 }),
    oldKekPurpose: authKeyPurposeEnum("oldKekPurpose").default("KEK").notNull(),
    newKekPurpose: authKeyPurposeEnum("newKekPurpose").default("KEK").notNull(),
  },
  (table) => [
    primaryKey({ name: "AuthKeyRotation_pkey", columns: [table.id] }),
    index("AuthKeyRotation_status_startedAt_idx").on(table.status, table.startedAt),
    index("AuthKeyRotation_oldKekId_idx").on(table.oldKekId),
    index("AuthKeyRotation_newKekId_idx").on(table.newKekId),
    uniqueIndex("AuthKeyRotation_one_in_flight_key")
      .on(sql`(1)`)
      .where(sql`${table.status} <> ALL (ARRAY['RETIRED'::"AuthKeyRotationStatus", 'ABORTED'::"AuthKeyRotationStatus"])`),
    check("AuthKeyRotation_distinct_keks_check", sql`${table.oldKekId}::text <> ${table.newKekId}::text`),
    check("AuthKeyRotation_oldKekPurpose_is_KEK_check", sql`${table.oldKekPurpose} = 'KEK'::"AuthKeyPurpose"`),
    check("AuthKeyRotation_newKekPurpose_is_KEK_check", sql`${table.newKekPurpose} = 'KEK'::"AuthKeyPurpose"`),
  ],
);
