import assert from "node:assert/strict";
import { test } from "node:test";

// Route modules capture the feature flag at module initialization.
// Import them only after forcing the prototype off, then verify that the
// safe deployment path returns before touching rate limits or database state.
test("OPAQUE login routes remain unavailable when the prototype is disabled", async () => {
  const previous = process.env.OPAQUE_PROTOTYPE_ENABLED;
  process.env.OPAQUE_PROTOTYPE_ENABLED = "false";

  try {
    const [{ POST: startLogin }, { POST: finishLogin }] = await Promise.all([
      import("../app/api/auth/opaque/login/start/route"),
      import("../app/api/auth/opaque/login/finish/route"),
    ]);

    const startResponse = await startLogin(new Request("http://localhost/api/auth/opaque/login/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "person@example.invalid", startLoginRequest: "YQ==" }),
    }));
    const finishResponse = await finishLogin(new Request("http://localhost/api/auth/opaque/login/finish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "person@example.invalid",
        challengeId: "00000000-0000-4000-8000-000000000000",
        finishLoginRequest: "YQ==",
      }),
    }));

    assert.equal(startResponse.status, 404);
    assert.equal(finishResponse.status, 404);
    assert.deepEqual(await startResponse.json(), { message: "OPAQUE 原型接口尚未启用" });
    assert.deepEqual(await finishResponse.json(), { message: "OPAQUE 原型接口尚未启用" });
  } finally {
    if (previous === undefined) delete process.env.OPAQUE_PROTOTYPE_ENABLED;
    else process.env.OPAQUE_PROTOTYPE_ENABLED = previous;
  }
});
