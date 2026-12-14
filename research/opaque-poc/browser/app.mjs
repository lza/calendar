import { createAndStoreDeviceIdentity, signDeviceChallenge, loadDeviceIdentity } from "./device-key.mjs";
import { runHttpDeviceRecovery, sendActiveSecureRequest, revokeDevice } from "./recovery-client.mjs";
import { deriveDirectionalKeys, encryptEnvelope, decryptEnvelope, randomNoncePrefix } from "../src/secure-channel.mjs";

const output = document.querySelector("#output");
const show = (value) => { output.textContent = JSON.stringify(value, null, 2); };

document.querySelector("#create").addEventListener("click", async () => {
  try {
    const result = await createAndStoreDeviceIdentity();
    show({ status: "created", ...result, note: "现在可以刷新页面，再点击签名测试。" });
  } catch (error) { show({ status: "error", message: error.message }); }
});

document.querySelector("#sign").addEventListener("click", async () => {
  try {
    const identity = await loadDeviceIdentity();
    if (!identity) throw new Error("请先生成设备密钥");
    const challenge = crypto.randomUUID() + ":" + Date.now();
    const result = await signDeviceChallenge(challenge);
    show({ status: "signed-after-load", challenge, ...result });
  } catch (error) { show({ status: "error", message: error.message }); }
});

document.querySelector("#channel").addEventListener("click", async () => {
  try {
    const sessionKey = crypto.getRandomValues(new Uint8Array(64));
    const salt = crypto.getRandomValues(new Uint8Array(32));
    const keys = await deriveDirectionalKeys(sessionKey, salt);
    const noncePrefix = randomNoncePrefix();
    const context = { channelId: crypto.randomUUID(), direction: "client-to-server", method: "POST", path: "/api/secure-poc" };
    const envelope = await encryptEnvelope({
      key: keys.clientToServer, noncePrefix, sequence: 1n, context,
      payload: { message: "browser-webcrypto-ok" },
    });
    const payload = await decryptEnvelope({ key: keys.clientToServer, noncePrefix, envelope, context });
    show({
      status: "browser-secure-channel-ok", payload,
      envelopeCiphertextLength: envelope.ciphertext.length,
      directionKeysSeparated: keys.clientToServer !== keys.serverToClient,
    });
  } catch (error) { show({ status: "error", message: error.message }); }
});

document.querySelector("#recover").addEventListener("click", async () => {
  try { show(await runHttpDeviceRecovery()); }
  catch (error) { show({ status: "error", message: error.message }); }
});

document.querySelector("#send").addEventListener("click", async () => {
  try { show(await sendActiveSecureRequest()); }
  catch (error) { show({ status: "error", message: error.message }); }
});

document.querySelector("#revoke").addEventListener("click", async () => {
  try { show(await revokeDevice()); }
  catch (error) { show({ status: "error", message: error.message }); }
});
