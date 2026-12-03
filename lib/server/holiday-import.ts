import { parse as parseYaml } from "yaml";
import { statutoryRulesDocumentSchema, annualScheduleDocumentSchema, type StatutoryRulesDocument, type AnnualScheduleDocument } from "@/lib/schemas/holiday-import";

export function parseStatutoryRulesYaml(source: string): StatutoryRulesDocument {
  const parsedYaml: unknown = parseYaml(source, { uniqueKeys: true, maxAliasCount: 0 });
  return statutoryRulesDocumentSchema.parse(parsedYaml);
}

export function parseAnnualScheduleYaml(source: string): AnnualScheduleDocument {
  const parsedYaml: unknown = parseYaml(source, { uniqueKeys: true, maxAliasCount: 0 });
  return annualScheduleDocumentSchema.parse(parsedYaml);
}
