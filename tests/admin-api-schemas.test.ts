import assert from "node:assert/strict";
import test from "node:test";
import {
  adminActivePatchSchema,
  adminRecordIdSchema,
  chinaFestivalAdminQuerySchema,
} from "../lib/schemas/admin-api";

test("admin active-state payload accepts only a boolean isActive field", () => {
  assert.deepEqual(adminActivePatchSchema.parse({ isActive: true }), { isActive: true });
  assert.deepEqual(adminActivePatchSchema.parse({ isActive: false }), { isActive: false });
  assert.equal(adminActivePatchSchema.safeParse({ isActive: "true" }).success, false);
  assert.equal(adminActivePatchSchema.safeParse({ isActive: true, extra: 1 }).success, false);
  assert.equal(adminActivePatchSchema.safeParse(null).success, false);
});

test("admin resource IDs must be UUIDs", () => {
  assert.equal(adminRecordIdSchema.safeParse("8d6d8e9a-30a4-4e30-9a5c-0d2d88b8c8f1").success, true);
  assert.equal(adminRecordIdSchema.safeParse("not-a-uuid").success, false);
  assert.equal(adminRecordIdSchema.safeParse("").success, false);
});

test("China festival admin query has explicit defaults and bounded page sizes", () => {
  assert.deepEqual(chinaFestivalAdminQuerySchema.parse({}), {
    page: 1,
    pageSize: 10,
    search: "",
  });
  assert.deepEqual(chinaFestivalAdminQuerySchema.parse({
    page: "12",
    pageSize: "50",
    search: "  春节  ",
  }), {
    page: 12,
    pageSize: 50,
    search: "春节",
  });
});

test("China festival admin query rejects malformed, duplicate-normalized and unknown values", () => {
  for (const input of [
    { page: "0" },
    { page: "-1" },
    { page: "1.5" },
    { page: "abc" },
    { page: "9007199254740992" },
    { pageSize: "15" },
    { extra: "unexpected" },
    { search: "x".repeat(81) },
  ]) {
    assert.equal(chinaFestivalAdminQuerySchema.safeParse(input).success, false);
  }
});
