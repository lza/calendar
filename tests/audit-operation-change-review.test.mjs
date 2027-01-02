import assert from "node:assert/strict";
import { test } from "node:test";
import { validateAuditOperationChangeReviews } from "../lib/security/audit-operation-change-review.mjs";

const operation = { method: "PATCH", route: "/api/example/[id]" };
const entry = { ...operation, operationKey: "calendar.example.id.patch" };
const evidence = ["tests/example.integration.test.ts"];
const review = { ...operation, disposition: "audit-impact", reason: "The route changes a protected state transition.", reviewedOperationKeys: [entry.operationKey], evidence };
const validate = (overrides = {}) => validateAuditOperationChangeReviews({
  changedOperations: [operation], catalogChanged: true, catalog: { entries: [entry], changeReviews: [review] }, ...overrides,
});

test("accepts a complete audit-impact review mapping operation keys and test evidence", () => assert.deepEqual(validate(), []));
test("accepts a no-audit-impact review with an explicit reason and test evidence", () => {
  assert.deepEqual(validate({ catalog: { entries: [entry], changeReviews: [{ ...review, disposition: "no-audit-impact", reviewedOperationKeys: [], reason: "Only response formatting changes; no protected action changes." }] } }), []);
});
test("does not require catalog review when no API operations changed", () => assert.deepEqual(validate({ changedOperations: [], catalogChanged: false }), []));
test("rejects changed handlers without a catalog update", () => assert.ok(validate({ catalogChanged: false }).some(error => error.includes("without updating"))));
test("rejects unsupported methods", () => assert.ok(validate({ changedOperations: [{ ...operation, method: "OPTIONS" }] }).some(error => error.includes("Unsupported"))));
test("rejects operations missing from the catalog", () => assert.ok(validate({ catalog: { entries: [], changeReviews: [] } }).some(error => error.includes("no catalog entry"))));
test("rejects missing explicit review", () => assert.ok(validate({ catalog: { entries: [entry], changeReviews: [] } }).some(error => error.includes("explicit audit change review"))));
test("rejects unknown review disposition", () => assert.ok(validate({ catalog: { entries: [entry], changeReviews: [{ ...review, disposition: "maybe" }] } }).some(error => error.includes("must declare"))));
test("rejects missing or too-short review reasons", () => {
  assert.ok(validate({ catalog: { entries: [entry], changeReviews: [{ ...review, reason: "" }] } }).some(error => error.includes("concrete reason")));
  assert.ok(validate({ catalog: { entries: [entry], changeReviews: [{ ...review, reason: 4 }] } }).some(error => error.includes("concrete reason")));
  assert.ok(validate({ catalog: { entries: [entry], changeReviews: [{ ...review, reason: undefined }] } }).some(error => error.includes("concrete reason")));
});
test("rejects missing or empty evidence", () => {
  assert.ok(validate({ catalog: { entries: [entry], changeReviews: [{ ...review, evidence: undefined }] } }).some(error => error.includes("requires test evidence")));
  assert.ok(validate({ catalog: { entries: [entry], changeReviews: [{ ...review, evidence: [] }] } }).some(error => error.includes("requires test evidence")));
});
test("rejects evidence without a test file", () => {
  assert.ok(validate({ catalog: { entries: [entry], changeReviews: [{ ...review, evidence: ["lib/example.ts"] }] } }).some(error => error.includes("at least one test file")));
  assert.ok(validate({ catalog: { entries: [entry], changeReviews: [{ ...review, evidence: [4] }] } }).some(error => error.includes("at least one test file")));
});
test("rejects unknown reviewed operation keys", () => assert.ok(validate({ catalog: { entries: [entry], changeReviews: [{ ...review, reviewedOperationKeys: ["calendar.other.patch"] }] } }).some(error => error.includes("not mapped"))));
test("requires all route operation keys for audit-impact reviews", () => {
  const second = { ...entry, operationKey: "calendar.example.id.patch.secondary" };
  const errors = validate({ catalog: { entries: [entry, second], changeReviews: [{ ...review, reviewedOperationKeys: [entry.operationKey] }] } });
  assert.ok(errors.some(error => error.includes("enumerate every operation key")));
});
test("no-audit-impact cannot list reviewed operation keys", () => assert.ok(validate({ catalog: { entries: [entry], changeReviews: [{ ...review, disposition: "no-audit-impact" }] } }).some(error => error.includes("must not claim"))));
test("missing reviewedOperationKeys defaults to an empty set and fails audit-impact completeness", () => {
  assert.ok(validate({ catalog: { entries: [entry], changeReviews: [{ ...review, reviewedOperationKeys: undefined }] } }).some(error => error.includes("enumerate every operation key")));
});

test("ignores unrelated route entries and review records before matching the changed operation", () => {
  const unrelatedEntry = { method: "GET", route: "/api/other", operationKey: "calendar.other.get" };
  const unrelatedReview = { method: "GET", route: "/api/other", disposition: "no-audit-impact", reason: "This is unrelated to the changed route.", reviewedOperationKeys: [], evidence };
  assert.deepEqual(validate({ catalog: { entries: [unrelatedEntry, entry], changeReviews: [unrelatedReview, review] } }), []);
});

test("allows no-audit-impact reviews when reviewedOperationKeys is omitted", () => {
  const omittedKeysReview = { ...review, disposition: "no-audit-impact", reviewedOperationKeys: undefined, reason: "The route changes presentation only, not protected operations." };
  assert.deepEqual(validate({ catalog: { entries: [entry], changeReviews: [omittedKeysReview] } }), []);
});

test("handles catalogs that omit entries and changeReviews collections", () => {
  const errors = validateAuditOperationChangeReviews({ changedOperations: [operation], catalog: {}, catalogChanged: true });
  assert.ok(errors.some(error => error.includes("no catalog entry")));
});
