# OPAQUE browser / Node.js proof of concept

This is an isolated research harness. It does not modify the production login flow,
Prisma schema, root package.json, or pnpm lockfile.

## Candidate and scope

- Candidate: `@serenity-kit/opaque@1.1.0` (exact version pin for reproducibility).
- OPAQUE implementation exposes browser and Node.js APIs and uses WebAssembly.
- The harness verifies registration, login, client/server session-key equality,
  server static public-key pinning, HKDF-SHA-256 directional key derivation,
  AES-256-GCM envelopes, AAD binding, and a replay-window primitive.
- For this pinned package version, the OPAQUE session key is URL-safe Base64
  representing 64 bytes. The POC decodes that value before importing it into HKDF.
- The browser page verifies that a non-extractable ECDSA P-256 private CryptoKey
  can be persisted in IndexedDB and used after a page reload.
- The same browser page exercises the browser-native Web Crypto implementation
  for HKDF and AES-GCM.
- This is not production-ready authentication or a production SecureChannel.

## Run the Node.js protocol and crypto tests

From the repository root:

```sh
pnpm --dir research/opaque-poc install
pnpm --dir research/opaque-poc test
```

The test creates an ephemeral OPAQUE server setup and in-memory credential record.
It does not access the calendar database or production environment variables.

## Run the browser device-key and Web Crypto smoke tests

```sh
pnpm --dir research/opaque-poc browser
```

Open http://localhost:4179 in a modern browser. Generate the device key once,
reload the page, then sign and verify a fresh challenge. Use the browser-channel
button to exercise HKDF and AES-GCM in the browser. The private key is
non-extractable and stored as a CryptoKey in IndexedDB. Clear the page's site data
to reset the demo.

## Security constraints

- Never use the test server setup or demo user as production credentials.
- Never log passwords, OPAQUE session keys, export keys, or private keys.
- Keep HTTPS mandatory outside localhost development.
- The OPAQUE session key is decoded only in memory and is not persisted.
- Directional traffic keys use distinct HKDF info labels.
- A 32-bit random nonce prefix plus a 64-bit per-direction sequence forms the
  96-bit AES-GCM nonce. Production must persist and atomically allocate sequence
  state per channel/key, and rotate before sequence exhaustion.
- The in-memory replay window is a test primitive only. Production needs an
  atomic shared replay store when multiple application instances are deployed.
- The browser device-key demo is not the complete device-resume handshake.
  Production recovery still needs server authentication, one-time challenges,
  device revocation, ephemeral ECDH, session binding, and abuse limits.

## Candidate limitations to measure

The package documents Argon2id key-stretching profiles. Its RFC-recommended
browser profile may take materially longer and use substantial memory on client
devices. The package's documented MacBook Pro M1 figures are vendor-provided
reference measurements, not measurements from this project. Benchmark target
desktop and mobile browsers before selecting production parameters.

The package's server setup is long-lived secret material. Rotating it invalidates
existing OPAQUE password files according to the package documentation. Production
key backup, rotation, migration, and disaster recovery must be designed before
deployment.

## References

- RFC 9807: https://datatracker.ietf.org/doc/rfc9807/
- Package: https://www.npmjs.com/package/@serenity-kit/opaque
- Integration guide: https://opaque-auth.com/docs/get-started/add-to-existing-project
- Upstream implementation and Next.js example: https://github.com/serenity-kit/opaque
