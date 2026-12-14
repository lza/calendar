import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto } from "node:crypto";
import { DeviceRecoveryService } from "../src/device-recovery.mjs";
import { decryptEnvelope, encryptEnvelope, randomNoncePrefix, ReplayWindow } from "../src/secure-channel.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const encoder = new TextEncoder();
const SERVER_PRIVATE_KEY_PKCS8 = "MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgix0m8RqJI4-xXpipcUeO9p0INPiCAYX588o16Y-CWuahRANCAAQosPhrPNitLtT23726upXIuOgPkuUfWtVCbprDKsR7HKAseJpnGgBfaJID8U6Hvg16ye331I-xlO3Z2XHFHfdO";
const SERVER_PUBLIC_KEY_SPKI = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEKLD4azzYrS7U9t-9urqVyLjoD5LlH1rVQm6awyrEexygLHiaZxoAX2iSA_FOh74Nesnt99SPsZTt2dlxxR33Tg";
const DEVICE_ID = "local-device";
const SECURE_PATH = "/api/poc/secure-echo";
const types = { ".html": "text/html; charset=utf-8", ".mjs": "text/javascript; charset=utf-8" };

function toBase64Url(bytes) { return Buffer.from(bytes).toString("base64url"); }
function fromBase64Url(value) { return new Uint8Array(Buffer.from(value, "base64url")); }
function parseCookies(header = "") {
  return Object.fromEntries(header.split(";").map((part) => part.trim().split("=")).filter(([key, value]) => key && value));
}
function sendJson(response, status, value, extraHeaders = {}) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extraHeaders });
  response.end(JSON.stringify(value));
}
async function readJson(request, maxBytes = 64 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("Request body too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}
function assertSameOrigin(request) {
  const origin = request.headers.origin;
  const host = request.headers.host;
  if (!origin || new URL(origin).host !== host) {
    const error = new Error("Cross-origin request rejected");
    error.statusCode = 403;
    throw error;
  }
}
function authenticatedSession(request, sessions) {
  const token = parseCookies(request.headers.cookie).poc_session;
  const session = token && sessions.get(token);
  if (!session) {
    const error = new Error("Missing or expired demo session");
    error.statusCode = 401;
    throw error;
  }
  return session;
}

export async function createRecoveryServer() {
  const privateKey = await webcrypto.subtle.importKey("pkcs8", Buffer.from(SERVER_PRIVATE_KEY_PKCS8, "base64url"), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const publicKey = await webcrypto.subtle.importKey("spki", Buffer.from(SERVER_PUBLIC_KEY_SPKI, "base64url"), { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
  const recovery = new DeviceRecoveryService({ signingKeys: { privateKey, publicKey } });
  // Each server instance owns its in-memory demo state. A newly created server
  // therefore models a process restart instead of sharing stale sessions.
  const sessions = new Map();
  const channels = new Map();

  const server = createServer(async (request, response) => {
    try {
      const pathname = new URL(request.url ?? "/", "http://localhost").pathname;

      if (pathname.startsWith("/api/")) {
        assertSameOrigin(request);
        if (request.method === "POST" && pathname === "/api/poc/session") {
          const existingToken = parseCookies(request.headers.cookie).poc_session;
          const existing = existingToken && sessions.get(existingToken);
          if (existing) return sendJson(response, 200, { authenticated: true, demo: true });
          const token = webcrypto.randomUUID();
          sessions.set(token, { userId: "poc-user", sessionId: webcrypto.randomUUID(), createdAt: Date.now() });
          return sendJson(response, 200, { authenticated: true, demo: true }, {
            "Set-Cookie": `poc_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=3600`,
          });
        }

        const session = authenticatedSession(request, sessions);
        if (request.method === "POST" && pathname === "/api/poc/device/enroll") {
          const body = await readJson(request);
          const result = await recovery.enrollDevice({ userId: session.userId, deviceId: DEVICE_ID, publicKeySpki: body.publicKeySpki });
          return sendJson(response, 200, result);
        }
        if (request.method === "POST" && pathname === "/api/poc/device/revoke") {
          const result = recovery.revokeDevice({ userId: session.userId, deviceId: DEVICE_ID });
          // Revocation is device-scoped, not session-scoped: remove channels
          // established by this device across every authenticated session.
          for (const [channelId, channel] of channels) {
            if (channel.userId === session.userId && channel.deviceId === DEVICE_ID) {
              channels.delete(channelId);
            }
          }
          return sendJson(response, 200, result);
        }
        if (request.method === "POST" && pathname === "/api/poc/device/challenge") {
          const result = await recovery.createChallenge({ userId: session.userId, sessionId: session.sessionId, deviceId: DEVICE_ID });
          return sendJson(response, 200, result);
        }
        if (request.method === "POST" && pathname === "/api/poc/device/complete") {
          const body = await readJson(request);
          const result = await recovery.completeRecovery({
            userId: session.userId,
            sessionId: session.sessionId,
            deviceId: DEVICE_ID,
            challengeId: body.challengeId,
            clientEphemeralSpki: body.clientEphemeralSpki,
            deviceSignature: body.deviceSignature,
          });
          const clientNoncePrefix = randomNoncePrefix(webcrypto);
          const serverNoncePrefix = randomNoncePrefix(webcrypto);
          channels.set(result.channelId, {
            userId: session.userId,
            sessionId: session.sessionId,
            deviceId: DEVICE_ID,
            clientToServer: result.clientToServer,
            serverToClient: result.serverToClient,
            clientNoncePrefix,
            serverNoncePrefix,
            replayWindow: new ReplayWindow(),
          });
          return sendJson(response, 200, {
            channelId: result.channelId,
            salt: result.salt,
            clientNoncePrefix: toBase64Url(clientNoncePrefix),
            serverNoncePrefix: toBase64Url(serverNoncePrefix),
          });
        }
        if (request.method === "POST" && pathname === SECURE_PATH) {
          const body = await readJson(request);
          const channel = channels.get(body?.channelId);
          if (!channel || channel.userId !== session.userId || channel.sessionId !== session.sessionId || channel.deviceId !== DEVICE_ID) {
            throw new Error("Secure channel is not active for this session and device");
          }
          const context = { channelId: body.channelId, direction: "client-to-server", method: "POST", path: SECURE_PATH };
          const payload = await decryptEnvelope({ key: channel.clientToServer, noncePrefix: channel.clientNoncePrefix, envelope: body.envelope, context, cryptoProvider: webcrypto });
          if (!channel.replayWindow.accept(body.envelope.sequence)) throw new Error("Replayed or stale request sequence");
          const responsePayload = { echo: payload, server: "node-http-poc", recovered: true };
          const responseEnvelope = await encryptEnvelope({
            key: channel.serverToClient,
            noncePrefix: channel.serverNoncePrefix,
            sequence: body.envelope.sequence,
            context: { channelId: body.channelId, direction: "server-to-client", method: "POST", path: SECURE_PATH, status: 200 },
            payload: responsePayload,
            cryptoProvider: webcrypto,
          });
          return sendJson(response, 200, { channelId: body.channelId, envelope: responseEnvelope });
        }
        return sendJson(response, 404, { error: "Not found" });
      }

      const relative = normalize(pathname === "/" ? "browser/index.html" : pathname.slice(1));
      if (relative.startsWith("..")) return response.writeHead(400).end("Invalid path");
      const content = await readFile(join(root, relative));
      response.writeHead(200, {
        "Content-Type": types[extname(relative)] ?? "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      });
      response.end(content);
    } catch (error) {
      const status = error.statusCode ?? 400;
      if (!response.headersSent) sendJson(response, status, { error: error.message });
      else response.destroy();
    }
  });

  return server;
}

export { SERVER_PUBLIC_KEY_SPKI };
