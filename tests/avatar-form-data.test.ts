import assert from "node:assert/strict";
import test from "node:test";
import { parseAvatarFormData } from "../lib/security/avatar-form-data";

test("avatar form accepts exactly one File field", () => {
  const form = new FormData();
  form.append("avatar", new File([new Uint8Array([1, 2, 3])], "avatar.png", { type: "image/png" }));
  const result = parseAvatarFormData(form);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.file.name, "avatar.png");
});

test("avatar form rejects a missing avatar", () => {
  assert.deepEqual(parseAvatarFormData(new FormData()), { ok: false, reason: "missing_avatar" });
});

test("avatar form rejects duplicate avatar fields", () => {
  const form = new FormData();
  form.append("avatar", new File(["first"], "first.png"));
  form.append("avatar", new File(["second"], "second.png"));
  assert.deepEqual(parseAvatarFormData(form), { ok: false, reason: "invalid_fields" });
});

test("avatar form rejects unknown fields, including alongside a valid avatar", () => {
  const form = new FormData();
  form.append("avatar", new File(["image"], "avatar.png"));
  form.append("unexpected", "value");
  assert.deepEqual(parseAvatarFormData(form), { ok: false, reason: "invalid_fields" });
});

test("avatar form rejects a non-File avatar value", () => {
  const form = new FormData();
  form.append("avatar", "not-a-file");
  assert.deepEqual(parseAvatarFormData(form), { ok: false, reason: "invalid_avatar" });
});
