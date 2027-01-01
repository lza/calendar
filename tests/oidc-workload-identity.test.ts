import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { verifyOidcWorkloadToken, type OidcWorkloadTrust } from "@carve-time/sso/maintenance/oidc-workload-identity";

const now = 1_800_000_000;
const trust: OidcWorkloadTrust = {
  issuer: "https://issuer.example.test",
  audience: "carve-time-maintenance",
  subject: "repo:lza/calendar:environment:maintenance",
  jwksUri: "https://issuer.example.test/.well-known/jwks.json",
};
const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = {
  ...(pair.publicKey.export({ format: "jwk" })),
  kid: "maintenance-key-1",
  use: "sig",
  alg: "RS256",
  key_ops: ["verify"],
};
const validClaims = {
  iss: trust.issuer,
  sub: trust.subject,
  aud: trust.audience,
  iat: now - 10,
  exp: now + 180,
};

function segment(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function token(options: {
  readonly header?: Record<string, unknown>;
  readonly claims?: Record<string, unknown>;
  readonly signer?: typeof pair.privateKey;
} = {}): string {
  const header = segment({ alg: "RS256", kid: "maintenance-key-1", ...options.header });
  const claims = segment({ ...validClaims, ...options.claims });
  const signed = Buffer.from(header + "." + claims, "ascii");
  const signature = sign("RSA-SHA256", signed, options.signer ?? pair.privateKey).toString("base64url");
  return header + "." + claims + "." + signature;
}

function fetcher(body: unknown, status = 200, headers: Record<string, string> = {}): typeof fetch {
  return async () => new Response(body === null ? null : typeof body === "string" ? body : (JSON.stringify(body) ?? ""), { status, headers });
}

function jwks(keys: unknown[] = [jwk]) {
  return { keys };
}

async function verify(value = token(), body: unknown = jwks(), overrideTrust: Partial<OidcWorkloadTrust> = {}, status = 200, headers: Record<string, string> = {}) {
  return verifyOidcWorkloadToken(value, { ...trust, ...overrideTrust }, {
    nowSeconds: now,
    fetcher: fetcher(body, status, headers),
  });
}

test("accepts a valid short-lived RS256 workload identity", async () => {
  assert.deepEqual(await verify(), { issuer: trust.issuer, subject: trust.subject });
});

test("accepts an exact single-entry audience array", async () => {
  assert.deepEqual(await verify(token({ claims: { aud: [trust.audience] } })), { issuer: trust.issuer, subject: trust.subject });
});

test("rejects malformed compact tokens, oversized tokens, and invalid base64url JSON", async () => {
  await assert.rejects(verifyOidcWorkloadToken("a.b", trust, { nowSeconds: now, fetcher: fetcher(jwks()) }), /COMPACT_FORM/);
  await assert.rejects(verifyOidcWorkloadToken("x".repeat(16_385), trust, { nowSeconds: now, fetcher: fetcher(jwks()) }), /INVALID_LENGTH/);
  await assert.rejects(verifyOidcWorkloadToken("!.e30.signature", trust, { nowSeconds: now, fetcher: fetcher(jwks()) }), /INVALID_ENCODING/);
  const invalidJson = Buffer.from("not-json").toString("base64url");
  await assert.rejects(verifyOidcWorkloadToken(invalidJson + ".e30.signature", trust, { nowSeconds: now, fetcher: fetcher(jwks()) }), /INVALID_JSON/);
});

test("rejects unsupported JWT headers and caller-directed key URLs", async () => {
  await assert.rejects(verify(token({ header: { alg: "HS256" } })), /UNSUPPORTED_HEADER/);
  await assert.rejects(verify(token({ header: { jku: "https://attacker.test/jwks" } })), /UNSUPPORTED_HEADER/);
  await assert.rejects(verify(token({ header: { x5u: "https://attacker.test/cert" } })), /UNSUPPORTED_HEADER/);
  await assert.rejects(verify(token({ header: { kid: "" } })), /UNSUPPORTED_HEADER/);
  await assert.rejects(verify(token({ header: { kid: 12 } })), /UNSUPPORTED_HEADER/);
});

test("requires complete trusted identity configuration and HTTPS JWKS", async () => {
  await assert.rejects(verify(token(), jwks(), { audience: "" }), /TRUST_CONFIGURATION_INVALID/);
  await assert.rejects(verify(token(), jwks(), { issuer: "" }), /TRUST_CONFIGURATION_INVALID/);
  await assert.rejects(verify(token(), jwks(), { subject: "" }), /TRUST_CONFIGURATION_INVALID/);
  await assert.rejects(verify(token(), jwks(), { jwksUri: "http://issuer.example.test/jwks" }), /MUST_USE_HTTPS/);
});

test("bounds JWKS fetch status, content length, stream size, body presence, JSON and shape", async () => {
  await assert.rejects(verify(token(), jwks(), {}, 503), /JWKS_FETCH_FAILED/);
  await assert.rejects(verify(token(), jwks(), {}, 200, { "content-length": "65537" }), /RESPONSE_TOO_LARGE/);
  const oversized = new Response(new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(65_537)); controller.close(); },
  }));
  await assert.rejects(verifyOidcWorkloadToken(token(), trust, { nowSeconds: now, fetcher: async () => oversized }), /RESPONSE_TOO_LARGE/);
  await assert.rejects(verifyOidcWorkloadToken(token(), trust, { nowSeconds: now, fetcher: async () => new Response(null) }), /RESPONSE_EMPTY/);
  await assert.rejects(verify(token(), "not-json"), /INVALID_JSON/);
  await assert.rejects(verify(token(), []), /INVALID_SHAPE/);
  await assert.rejects(verify(token(), { keys: "invalid" }), /INVALID_KEYS/);
  await assert.rejects(verifyOidcWorkloadToken("a..b", trust, { nowSeconds: now, fetcher: fetcher(jwks()) }), /COMPACT_FORM/);
  await assert.rejects(verifyOidcWorkloadToken(".e30.signature", trust, { nowSeconds: now, fetcher: fetcher(jwks()) }), /COMPACT_FORM/);
  const arraySegment = Buffer.from("[]").toString("base64url");
  await assert.rejects(verifyOidcWorkloadToken(arraySegment + ".e30.signature", trust, { nowSeconds: now, fetcher: fetcher(jwks()) }), /INVALID_JSON/);
});

test("rejects missing, duplicate and malformed signing keys", async () => {
  await assert.rejects(verify(token(), jwks([])), /SIGNING_KEY_NOT_UNIQUE/);
  await assert.rejects(verify(token(), jwks([jwk, jwk])), /SIGNING_KEY_NOT_UNIQUE/);
  await assert.rejects(verify(token(), jwks([null])), /SIGNING_KEY_NOT_UNIQUE/);
  await assert.rejects(verify(token(), jwks([{ ...jwk, kid: "other-key" }])), /SIGNING_KEY_NOT_UNIQUE/);
  await assert.rejects(verify(token(), jwks([{ ...jwk, kty: "EC" }])), /SIGNING_KEY_NOT_UNIQUE/);
  await assert.rejects(verify(token(), jwks([{ ...jwk, use: "enc" }])), /SIGNING_KEY_NOT_UNIQUE/);
  await assert.rejects(verify(token(), jwks([{ ...jwk, alg: "RS512" }])), /SIGNING_KEY_NOT_UNIQUE/);
  await assert.rejects(verify(token(), jwks([{ ...jwk, key_ops: ["sign"] }])), /SIGNING_KEY_NOT_UNIQUE/);
  await assert.rejects(verify(token(), jwks([{ kid: "maintenance-key-1", kty: "RSA", use: "sig", alg: "RS256" }])), /SIGNING_KEY_INVALID/);
});

test("rejects signatures that do not match the trusted JWKS key", async () => {
  const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
  await assert.rejects(verify(token({ signer: other.privateKey })), /SIGNATURE_INVALID/);
  await assert.rejects(verifyOidcWorkloadToken(token().slice(0, -1) + "!", trust, { nowSeconds: now, fetcher: fetcher(jwks()) }), /INVALID_SIGNATURE_ENCODING/);
});

test("requires exact issuer, subject and audience", async () => {
  await assert.rejects(verify(token({ claims: { iss: "https://other.example.test" } })), /CLAIMS_MISMATCH/);
  await assert.rejects(verify(token({ claims: { sub: "other-subject" } })), /CLAIMS_MISMATCH/);
  await assert.rejects(verify(token({ claims: { aud: "other-audience" } })), /CLAIMS_MISMATCH/);
  await assert.rejects(verify(token({ claims: { aud: 42 } })), /CLAIMS_MISMATCH/);
  await assert.rejects(verify(token({ claims: { aud: [trust.audience, "other-audience"] } })), /CLAIMS_MISMATCH/);
});

test("rejects malformed, expired, future and overlong token time claims", async () => {
  await assert.rejects(verify(token({ claims: { exp: "later" } })), /TIME_CLAIMS_INVALID/);
  await assert.rejects(verify(token({ claims: { iat: "earlier" } })), /TIME_CLAIMS_INVALID/);
  await assert.rejects(verify(token({ claims: { exp: now - 1 } })), /EXPIRED_OR_NOT_YET_VALID/);
  await assert.rejects(verify(token({ claims: { iat: now + 31, exp: now + 100 } })), /EXPIRED_OR_NOT_YET_VALID/);
  await assert.rejects(verify(token({ claims: { iat: now - 400, exp: now + 100 } })), /EXPIRED_OR_NOT_YET_VALID/);
  await assert.rejects(verify(token({ claims: { iat: now - 10, exp: now - 10 } })), /EXPIRED_OR_NOT_YET_VALID/);
  await assert.rejects(verify(token({ claims: { iat: now + 20, exp: now + 10 } })), /EXPIRED_OR_NOT_YET_VALID/);
  await assert.rejects(verify(token({ claims: { nbf: now + 31 } })), /EXPIRED_OR_NOT_YET_VALID/);
  await assert.rejects(verify(token({ claims: { nbf: "later" } })), /TIME_CLAIMS_INVALID/);
});
