import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { customFestivalScopeEnum } from "./enums.js";

export const calendarSettings = pgTable(
  "CalendarSettings",
  {
    id: uuid("id").notNull(),
    userId: uuid("userId").notNull(),
    year: integer("year").default(2027).notNull(),
    paperSize: varchar("paperSize", { length: 16 }).default("A4").notNull(),
    orientation: varchar("orientation", { length: 16 }).default("landscape").notNull(),
    weekStart: varchar("weekStart", { length: 16 }).default("monday").notNull(),
    lunarFormat: varchar("lunarFormat", { length: 16 }).default("short").notNull(),
    showLunar: boolean("showLunar").default(true).notNull(),
    showSolarTerms: boolean("showSolarTerms").default(true).notNull(),
    showFestivals: boolean("showFestivals").default(true).notNull(),
    showChinaHolidays: boolean("showChinaHolidays").default(true).notNull(),
    showCustomFestivals: boolean("showCustomFestivals").default(true).notNull(),
    themeColor: varchar("themeColor", { length: 7 }).default("#6486a5").notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, precision: 3 }).notNull(),
  },
  (table) => [
    primaryKey({ name: "CalendarSettings_pkey", columns: [table.id] }),
    uniqueIndex("CalendarSettings_userId_key").on(table.userId),
  ],
);

export const customFestival = pgTable(
  "CustomFestival",
  {
    id: uuid("id").notNull(),
    userId: uuid("userId").notNull(),
    name: varchar("name", { length: 50 }).notNull(),
    startDate: date("startDate", { mode: "date" }).notNull(),
    endDate: date("endDate", { mode: "date" }).notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, precision: 3 }).notNull(),
    scope: customFestivalScopeEnum("scope").default("PERSONAL").notNull(),
  },
  (table) => [
    primaryKey({ name: "CustomFestival_pkey", columns: [table.id] }),
    index("CustomFestival_userId_startDate_idx").on(table.userId, table.startDate),
    index("CustomFestival_userId_endDate_idx").on(table.userId, table.endDate),
    index("CustomFestival_scope_startDate_idx").on(table.scope, table.startDate),
    index("CustomFestival_scope_endDate_idx").on(table.scope, table.endDate),
    check("CustomFestival_date_range_check", sql`${table.endDate} >= ${table.startDate}`),
  ],
);

export const chinaFestival = pgTable(
  "ChinaFestival",
  {
    id: uuid("id").notNull(),
    country: varchar("country", { length: 2 }).default("CN").notNull(),
    key: varchar("key", { length: 60 }).notNull(),
    name: varchar("name", { length: 50 }).notNull(),
    dateRule: jsonb("dateRule").notNull(),
    description: varchar("description", { length: 300 }),
    isActive: boolean("isActive").default(true).notNull(),
    sortOrder: integer("sortOrder").default(0).notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
    updatedAt: timestamp("updatedAt", { withTimezone: true, precision: 3 }).notNull(),
    dateRuleSchemaVersion: integer("dateRuleSchemaVersion").default(1).notNull(),
  },
  (table) => [
    primaryKey({ name: "ChinaFestival_pkey", columns: [table.id] }),
    uniqueIndex("ChinaFestival_country_key_key").on(table.country, table.key),
    index("ChinaFestival_country_isActive_sortOrder_idx").on(
      table.country,
      table.isActive,
      table.sortOrder,
    ),
    check(
      "ChinaFestival_dateRuleSchemaVersion_check",
      sql`${table.dateRuleSchemaVersion} > 0`,
    ),
  ],
);

export const statutoryRuleSet = pgTable(
  "StatutoryRuleSet",
  {
    id: uuid("id").notNull(),
    country: varchar("country", { length: 2 }).default("CN").notNull(),
    schemaVersion: integer("schemaVersion").notNull(),
    version: varchar("version", { length: 40 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    legalBasis: jsonb("legalBasis").notNull(),
    effectiveFrom: date("effectiveFrom", { mode: "date" }).notNull(),
    effectiveTo: date("effectiveTo", { mode: "date" }),
    rules: jsonb("rules").notNull(),
    sourceYaml: text("sourceYaml").notNull(),
    isActive: boolean("isActive").default(true).notNull(),
    importedById: uuid("importedById").notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => [
    primaryKey({ name: "StatutoryRuleSet_pkey", columns: [table.id] }),
    uniqueIndex("StatutoryRuleSet_country_version_key").on(table.country, table.version),
    index("StatutoryRuleSet_country_isActive_effectiveFrom_idx").on(
      table.country,
      table.isActive,
      table.effectiveFrom,
    ),
    check(
      "StatutoryRuleSet_effective_range_check",
      sql`${table.effectiveTo} IS NULL OR ${table.effectiveTo} >= ${table.effectiveFrom}`,
    ),
  ],
);

export const annualHolidaySchedule = pgTable(
  "AnnualHolidaySchedule",
  {
    id: uuid("id").notNull(),
    country: varchar("country", { length: 2 }).default("CN").notNull(),
    schemaVersion: integer("schemaVersion").notNull(),
    year: integer("year").notNull(),
    version: varchar("version", { length: 40 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    notice: jsonb("notice").notNull(),
    holidayPeriods: jsonb("holidayPeriods").notNull(),
    makeupWorkdays: jsonb("makeupWorkdays").notNull(),
    sourceYaml: text("sourceYaml").notNull(),
    isActive: boolean("isActive").default(true).notNull(),
    importedById: uuid("importedById").notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true, precision: 3 }).default(sql`CURRENT_TIMESTAMP`).notNull(),
  },
  (table) => [
    primaryKey({ name: "AnnualHolidaySchedule_pkey", columns: [table.id] }),
    uniqueIndex("AnnualHolidaySchedule_country_year_version_key").on(
      table.country,
      table.year,
      table.version,
    ),
    index("AnnualHolidaySchedule_country_year_isActive_idx").on(
      table.country,
      table.year,
      table.isActive,
    ),
    check(
      "AnnualHolidaySchedule_year_check",
      sql`${table.year} >= 1900 AND ${table.year} <= 2100`,
    ),
  ],
);
