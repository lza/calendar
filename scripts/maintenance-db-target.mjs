export function assertSamePostgresTarget(expectedUrl: string, actualUrl: string): void {
  let expected: URL;
  let actual: URL;
  try {
    expected = new URL(expectedUrl);
    actual = new URL(actualUrl);
  } catch {
    throw new Error("PostgreSQL target URLs must be valid.");
  }

  const identity = (url: URL) => ({
    protocol: url.protocol,
    hostname: url.hostname.toLowerCase(),
    port: url.port || "5432",
    database: decodeURIComponent(url.pathname.replace(/^\/+/, "")),
  });
  const left = identity(expected);
  const right = identity(actual);
  if (left.protocol !== right.protocol || left.hostname !== right.hostname
    || left.port !== right.port || left.database !== right.database) {
    throw new Error("PostgreSQL target identity does not match the explicitly configured disposable database.");
  }
}
