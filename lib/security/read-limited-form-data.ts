export type LimitedFormDataResult =
  | { ok: true; value: FormData }
  | { ok: false; reason: "too_large" | "invalid_form_data" };

export async function readLimitedFormData(
  request: Request,
  maxBytes: number,
): Promise<LimitedFormDataResult> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new RangeError("maxBytes must be a positive safe integer");
  }
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;/i.test(contentType) || !/\bboundary=/i.test(contentType)) {
    return { ok: false, reason: "invalid_form_data" };
  }
  const declaredLength = request.headers.get("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > maxBytes) {
    return { ok: false, reason: "too_large" };
  }
  if (!request.body) return { ok: false, reason: "invalid_form_data" };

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
        return { ok: false, reason: "invalid_form_data" };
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
    const boundedRequest = new Request(request.url, {
      method: "POST",
      headers: { "content-type": contentType },
      body: bytes,
    });
    return { ok: true, value: await boundedRequest.formData() };
  } catch {
    return { ok: false, reason: "invalid_form_data" };
  } finally {
    bytes.fill(0);
    for (const chunk of chunks) chunk.fill(0);
  }
}
