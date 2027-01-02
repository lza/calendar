const DEFAULT_MAX_BODY_BYTES = 16 * 1024;

export type LimitedJsonResult =
  | { ok: true; value: unknown }
  | { ok: false; reason: "too_large" | "invalid_json" };

export async function readLimitedJson(
  request: Request,
  maxBytes = DEFAULT_MAX_BODY_BYTES,
): Promise<LimitedJsonResult> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new RangeError("maxBytes must be a positive safe integer");
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > maxBytes) {
    return { ok: false, reason: "too_large" };
  }
  if (!request.body) return { ok: false, reason: "invalid_json" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      let part: ReadableStreamReadResult<Uint8Array>;
      try {
        part = await reader.read();
      } catch {
        for (const chunk of chunks) chunk.fill(0);
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "invalid_json" };
      }
      if (part.done) break;
      total += part.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        for (const chunk of chunks) chunk.fill(0);
        part.value.fill(0);
        return { ok: false, reason: "too_large" };
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, reason: "invalid_json" };
  } finally {
    bytes.fill(0);
    for (const chunk of chunks) chunk.fill(0);
  }
}

/** Accept only canonical standard or URL-safe Base64 encodings. */
export function isCanonicalBase64(value: string): boolean {
  if (!/^[A-Za-z0-9_+/-]+={0,2}$/.test(value)) return false;
  // Do not accept mixed standard and URL-safe alphabets in one encoding.
  if (/[+/]/.test(value) && /[-_]/.test(value)) return false;
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const decoded = Buffer.from(normalized, "base64");
  if (decoded.length === 0) return false;
  const canonical = decoded.toString("base64");
  const suppliedWithoutPadding = normalized.replace(/=+$/, "");
  if (canonical.replace(/=+$/, "") !== suppliedWithoutPadding) return false;
  return normalized.includes("=") ? normalized === canonical : true;
}
