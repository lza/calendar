import assert from "node:assert/strict";
import test from "node:test";
import {
  parseAnnualScheduleYaml,
  parseStatutoryRulesYaml,
} from "../lib/server/holiday-import";

const annualYaml = "kind: cn.annual-holiday-schedule\nschemaVersion: 1\ncountry: CN\nyear: 2027\nversion: \"2027.1\"\ntitle: \"2027年节假日安排\"\nnotice:\n  authority: \"国务院办公厅\"\n  documentNo: \"国办发明电〔2026〕10号\"\n  issuedAt: \"2026-11-05\"\n  sourceUrl: \"https://example.gov.cn/notice\"\nholidayPeriods:\n  - name: \"元旦\"\n    startDate: \"2027-01-01\"\n    endDate: \"2027-01-03\"\nmakeupWorkdays:\n  - \"2027-01-31\"\n";
const statutoryYaml = "kind: cn.statutory-holiday-rules\nschemaVersion: 1\ncountry: CN\nversion: \"2027-01-01\"\ntitle: \"2027年适用规则\"\nlegalBasis:\n  authority: \"国务院\"\n  documentNo: \"国务院令第795号\"\n  issuedAt: \"2024-11-10\"\n  effectiveFrom: \"2025-01-01\"\n  sourceUrl: \"https://example.gov.cn/law\"\nrules:\n  - id: new-year\n    name: \"元旦\"\n    scope: all-citizens\n    durationMinutes: 480\n    dateRule:\n      type: solar-fixed\n      month: 1\n      day: 1\n      offsetDays: 0\n      durationDays: 1\n  - id: womens-day\n    name: \"妇女节\"\n    scope: partial-citizens\n    beneficiary: \"妇女\"\n    durationMinutes: 240\n    dateRule:\n      type: solar-fixed\n      month: 3\n      day: 8\n      offsetDays: 0\n      durationDays: 1\n";

test("annual schedule YAML parser accepts a valid document", () => {
  const parsed = parseAnnualScheduleYaml(annualYaml);
  assert.equal(parsed.year, 2027);
  assert.equal(parsed.holidayPeriods.length, 1);
  assert.deepEqual(parsed.makeupWorkdays, ["2027-01-31"]);
});

test("annual schedule parser rejects malformed YAML and duplicate mapping keys", () => {
  assert.throws(() => parseAnnualScheduleYaml("kind: [unterminated"));
  assert.throws(() => parseAnnualScheduleYaml(annualYaml.replace("year: 2027", "year: 2027\nyear: 2028")));
});

test("annual schedule parser rejects unknown fields and invalid dates", () => {
  assert.throws(() => parseAnnualScheduleYaml(annualYaml.replace("country: CN", "country: CN\nunexpected: true")));
  assert.throws(() => parseAnnualScheduleYaml(annualYaml.replace("2027-01-03", "2027-02-30")));
});

test("annual schedule parser rejects cross-year, reversed and overlapping periods", () => {
  assert.throws(() => parseAnnualScheduleYaml(annualYaml.replace("2027-01-03", "2028-01-03")));
  assert.throws(() => parseAnnualScheduleYaml(annualYaml.replace("2027-01-01", "2027-01-04").replace("2027-01-03", "2027-01-02")));
  const overlapping = annualYaml.replace(
    'makeupWorkdays:\n  - "2027-01-31"\n',
    '  - name: "春节"\n    startDate: "2027-01-03"\n    endDate: "2027-01-05"\nmakeupWorkdays:\n  - "2027-01-31"\n',
  );
  assert.throws(() => parseAnnualScheduleYaml(overlapping));
});

test("annual schedule parser rejects duplicate makeup dates and makeup inside a holiday", () => {
  assert.throws(() => parseAnnualScheduleYaml(annualYaml.replace(
    '  - "2027-01-31"\n',
    '  - "2027-01-31"\n  - "2027-01-31"\n',
  )));
  assert.throws(() => parseAnnualScheduleYaml(annualYaml.replace("2027-01-31", "2027-01-02")));
});

test("statutory rules YAML parser accepts a valid document", () => {
  const parsed = parseStatutoryRulesYaml(statutoryYaml);
  assert.equal(parsed.rules.length, 2);
  assert.equal(parsed.rules[0]?.id, "new-year");
});

test("statutory rules parser rejects malformed YAML, duplicate keys and unknown fields", () => {
  assert.throws(() => parseStatutoryRulesYaml("rules: ["));
  assert.throws(() => parseStatutoryRulesYaml(statutoryYaml.replace("country: CN", "country: CN\ncountry: US")));
  assert.throws(() => parseStatutoryRulesYaml(statutoryYaml.replace("country: CN", "country: CN\nextra: true")));
});

test("statutory rules parser rejects duplicate IDs and invalid solar dates", () => {
  const duplicateIds = statutoryYaml.replace("id: womens-day", "id: new-year");
  assert.throws(() => parseStatutoryRulesYaml(duplicateIds));
  const impossibleDate = statutoryYaml.replace("month: 1\\n      day: 1", "month: 2\\n      day: 30");
  assert.throws(() => parseStatutoryRulesYaml(impossibleDate));
});

test("statutory rules parser enforces effective date order and partial-holiday beneficiaries", () => {
  assert.throws(() => parseStatutoryRulesYaml(statutoryYaml.replace("effectiveFrom: \"2025-01-01\"", "effectiveFrom: \"2026-01-01\"").replace(
    "sourceUrl: \"https://example.gov.cn/law\"",
    "effectiveTo: \"2025-12-31\"\n  sourceUrl: \"https://example.gov.cn/law\"",
  )));
  assert.throws(() => parseStatutoryRulesYaml(statutoryYaml.replace('beneficiary: "妇女"\n', "")));
});
