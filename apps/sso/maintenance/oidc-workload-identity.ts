import { createPublicKey, verify as verifySignature, type JsonWebKey } from "node:crypto";

export interface OidcWorkloadIdentity {
  readonly issuer: string;
  readonly subject: string;
}

export interface OidcWorkloadTrust {
  readonly issuer: string;
  readonly audience: string;
  readonly subject: string;
  readonly jwksUri: string;
}

type JwtHeader = { alg?: unknown; kid?: unknown; typ?: unknown; jku?: unknown; x5u?: unknown };
type JwtClaims = { iss?: unknown; sub?: unknown; aud?: unknown; exp?: unknown; nbf?: unknown; iat?: unknown };

function decodeJsonSegment<T>(segment: string): T {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) throw new Error("OIDC_WORKLOAD_TOKEN_INVALID_ENCODING");
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.from(segment, "base64url").toString("utf8")); }
  catch { throw new Error("OIDC_WORKLOAD_TOKEN_INVALID_JSON"); }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("OIDC_WORKLOAD_TOKEN_INVALID_JSON");
  return parsed as T;
}

async function readBoundedJson(response: Response): Promise<unknown> {
  if (!response.ok) throw new Error("OIDC_JWKS_FETCH_FAILED");
  const length = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > 65_536) throw new Error("OIDC_JWKS_RESPONSE_TOO_LARGE");
  if (!response.body) throw new Error("OIDC_JWKS_RESPONSE_EMPTY");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > 65_536) {
        await reader.cancel();
        throw new Error("OIDC_JWKS_RESPONSE_TOO_LARGE");
      }
      chunks.push(next.value);
    }
  } finally { reader.releaseLock(); }
  let value: unknown;
  try {
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch { throw new Error("OIDC_JWKS_RESPONSE_INVALID_JSON"); }
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("OIDC_JWKS_RESPONSE_INVALID_SHAPE");
  return value;
}

/** Verify a short-lived RS256 workload token before any database Pool is created. */
export async function verifyOidcWorkloadToken(
  token: string,
  trust: OidcWorkloadTrust,
  options: { readonly nowSeconds?: number; readonly fetcher?: typeof fetch } = {},
): Promise<OidcWorkloadIdentity> {
  if (token.length === 0 || token.length > 16_384) throw new Error("OIDC_WORKLOAD_TOKEN_INVALID_LENGTH");
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) throw new Error("OIDC_WORKLOAD_TOKEN_INVALID_COMPACT_FORM");
  const [encodedHeader, encodedClaims, encodedSignature] = parts;
  if (!encodedHeader || !encodedClaims || !encodedSignature) throw new Error("OIDC_WORKLOAD_TOKEN_INVALID_COMPACT_FORM");
  const header = decodeJsonSegment<JwtHeader>(encodedHeader);
  const claims = decodeJsonSegment<JwtClaims>(encodedClaims);
  if (header.alg !== "RS256" || typeof header.kid !== "string" || header.kid.length === 0 || header.jku !== undefined || header.x5u !== undefined) {
    throw new Error("OIDC_WORKLOAD_TOKEN_UNSUPPORTED_HEADER");
  }
  if (!trust.issuer || !trust.audience || !trust.subject) throw new Error("OIDC_WORKLOAD_TRUST_CONFIGURATION_INVALID");
  const jwksUrl = new URL(trust.jwksUri);
  if (jwksUrl.protocol !== "https:") throw new Error("OIDC_JWKS_URI_MUST_USE_HTTPS");
  const fetcher = options.fetcher ?? fetch;
  const response = await fetcher(jwksUrl, { method: "GET", redirect: "error", signal: AbortSignal.timeout(3000), headers: { accept: "application/json" } });
  const jwks = await readBoundedJson(response) as { keys?: unknown };
  if (!Array.isArray(jwks.keys)) throw new Error("OIDC_JWKS_RESPONSE_INVALID_KEYS");
  const matches = jwks.keys.filter((key): key is JsonWebKey & { kid: string } => {
    if (key === null || typeof key !== "object" || Array.isArray(key)) return false;
    const candidate = key as JsonWebKey;
    const keyOps = candidate["key_ops"];
    return candidate["kid"] === header.kid
      && candidate["kty"] === "RSA"
      && (candidate["use"] === undefined || candidate["use"] === "sig")
      && (candidate["alg"] === undefined || candidate["alg"] === "RS256")
      && (keyOps === undefined || (Array.isArray(keyOps) && keyOps.includes("verify")));
  });
  if (matches.length !== 1) throw new Error("OIDC_JWKS_SIGNING_KEY_NOT_UNIQUE");
  const signingKey = matches[0];
  if (!signingKey) throw new Error("OIDC_JWKS_SIGNING_KEY_NOT_UNIQUE");
  let publicKey;
  try { publicKey = createPublicKey({ key: signingKey, format: "jwk" }); }
  catch { throw new Error("OIDC_JWKS_SIGNING_KEY_INVALID"); }
  const signedContent = Buffer.from(encodedHeader + "." + encodedClaims, "ascii");
  if (!/^[A-Za-z0-9_-]+$/.test(encodedSignature)) throw new Error("OIDC_WORKLOAD_TOKEN_INVALID_SIGNATURE_ENCODING");
  const signature = Buffer.from(encodedSignature, "base64url");
  if (!verifySignature("RSA-SHA256", signedContent, publicKey, signature)) throw new Error("OIDC_WORKLOAD_TOKEN_SIGNATURE_INVALID");

  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const audienceMatches = typeof claims.aud === "string" ? claims.aud === trust.audience
    : Array.isArray(claims.aud) && claims.aud.length === 1 && claims.aud[0] === trust.audience;
  if (claims.iss !== trust.issuer || claims.sub !== trust.subject || !audienceMatches) throw new Error("OIDC_WORKLOAD_TOKEN_CLAIMS_MISMATCH");
  if (!Number.isSafeInteger(claims.exp) || !Number.isSafeInteger(claims.iat) || (claims.nbf !== undefined && !Number.isSafeInteger(claims.nbf))) {
    throw new Error("OIDC_WORKLOAD_TOKEN_TIME_CLAIMS_INVALID");
  }
  const exp = claims.exp as number;
  const iat = claims.iat as number;
  const nbf = claims.nbf as number | undefined;
  if (exp <= now || iat > now + 30 || exp <= iat || exp - iat > 300 || (nbf !== undefined && nbf > now + 30)) {
    throw new Error("OIDC_WORKLOAD_TOKEN_EXPIRED_OR_NOT_YET_VALID");
  }
  return { issuer: trust.issuer, subject: trust.subject };
}
