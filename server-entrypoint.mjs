import process from "node:process";
import { pathToFileURL } from "node:url";
import { installProcessExitLifecycle } from "./server-process-exit-lifecycle.mjs";

const lifecycleKey = "__carveTimeSsoRequestRateLimitProcessLifecycleManaged";
const shutdownKey = "__carveTimeSsoRequestRateLimitShutdown";

async function main() {
  globalThis[lifecycleKey] = true;
  installProcessExitLifecycle({
    processObject: process,
    shutdown: async () => {
      const shutdown = globalThis[shutdownKey];
      if (typeof shutdown === "function") await shutdown();
    },
  });
  await import("./server.js");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    const errorCode = error instanceof Error ? error.name : "UnknownError";
    process.stderr.write(JSON.stringify({ level: "error", event: "standalone.server.start_failed", errorCode }) + "\n");
    process.exit(1);
  });
}
