const supportedMethods = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

export function validateAuditOperationChangeReviews({ changedOperations, catalog, catalogChanged }) {
  const errors = [];
  if (changedOperations.length === 0) return errors;
  if (!catalogChanged) errors.push("API route handlers changed without updating config/audit-operation-catalog.json for explicit audit review.");
  const entries = catalog.entries ?? [];
  const reviews = catalog.changeReviews ?? [];
  for (const operation of changedOperations) {
    if (!supportedMethods.has(operation.method)) {
      errors.push("Unsupported changed API method: " + operation.method + " " + operation.route);
      continue;
    }
    const matchingEntries = entries.filter(entry => entry.method === operation.method && entry.route === operation.route);
    if (matchingEntries.length === 0) {
      errors.push("Changed API operation has no catalog entry: " + operation.method + " " + operation.route);
      continue;
    }
    const review = reviews.find(item => item.method === operation.method && item.route === operation.route);
    if (!review) {
      errors.push("Changed API operation lacks an explicit audit change review: " + operation.method + " " + operation.route);
      continue;
    }
    if (!["audit-impact", "no-audit-impact"].includes(review.disposition)) errors.push("Audit change review must declare audit-impact or no-audit-impact: " + operation.method + " " + operation.route);
    if (typeof review.reason !== "string" || review.reason.trim().length < 12) errors.push("Audit change review requires a concrete reason: " + operation.method + " " + operation.route);
    if (!Array.isArray(review.evidence) || review.evidence.length === 0) errors.push("Audit change review requires test evidence: " + operation.method + " " + operation.route);
    else if (!review.evidence.some(path => typeof path === "string" && path.startsWith("tests/"))) errors.push("Audit change review must reference at least one test file: " + operation.method + " " + operation.route);
    for (const key of review.reviewedOperationKeys ?? []) {
      if (!matchingEntries.some(entry => entry.operationKey === key)) errors.push("Audit change review references an operation key not mapped to this route: " + key);
    }
    if (review.disposition === "audit-impact") {
      const reviewed = new Set(review.reviewedOperationKeys ?? []);
      for (const entry of matchingEntries) {
        if (!reviewed.has(entry.operationKey)) errors.push("Audit-impact review must enumerate every operation key for the route: " + entry.operationKey);
      }
    }
    if (review.disposition === "no-audit-impact" && (review.reviewedOperationKeys?.length ?? 0) > 0) errors.push("No-audit-impact review must not claim changed operation keys: " + operation.route);
  }
  return errors;
}
