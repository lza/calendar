/** Await the app-owned Pool shutdown before allowing the host process to exit. */
export function installProcessExitLifecycle({ processObject, shutdown }) {
  const originalExit = processObject.exit.bind(processObject);
  let exitPromise;
  processObject.exit = (code) => {
    if (!exitPromise) {
      const requestedCode = code;
      exitPromise = Promise.resolve()
        .then(() => shutdown())
        .then(() => requestedCode)
        .catch((error) => {
          const errorCode = error instanceof Error ? error.name : "UnknownError";
          try {
            processObject.stderr.write(JSON.stringify({
              level: "error", event: "sso.request_rate_limit.pool_close_failed", errorCode,
            }) + "\n");
          } catch {
            // Process termination must not be blocked by a broken stderr stream.
          }
          return requestedCode === undefined || requestedCode === 0 ? 1 : requestedCode;
        })
        .then((finalCode) => originalExit(finalCode));
    }
    return undefined;
  };
  return () => exitPromise ?? Promise.resolve();
}
