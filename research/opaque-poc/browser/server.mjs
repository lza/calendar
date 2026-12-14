import { createRecoveryServer } from "./recovery-server.mjs";

const server = await createRecoveryServer();
server.listen(4179, "127.0.0.1", () => {
  process.stdout.write("OPAQUE device-recovery POC: http://localhost:4179\n");
});
