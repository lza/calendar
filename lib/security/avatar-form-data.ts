export type AvatarFormDataResult =
  | { ok: true; file: File }
  | { ok: false; reason: "missing_avatar" | "invalid_fields" | "invalid_avatar" };

export function parseAvatarFormData(form: FormData): AvatarFormDataResult {
  const entries = Array.from(form.entries());
  if (entries.length === 0) return { ok: false, reason: "missing_avatar" };
  if (entries.length !== 1 || entries[0]?.[0] !== "avatar") {
    return { ok: false, reason: "invalid_fields" };
  }

  const values = form.getAll("avatar");
  if (values.length !== 1) return { ok: false, reason: "invalid_fields" };
  const value = values[0];
  if (!(value instanceof File)) return { ok: false, reason: "invalid_avatar" };
  return { ok: true, file: value };
}
