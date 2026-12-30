export type LogoutResult = "success" | "http-failure" | "network-failure";
type LogoutFetcher = typeof fetch;
/** Only a confirmed HTTP + body success may trigger logout navigation. */
export async function requestLogout(fetcher: LogoutFetcher = fetch): Promise<LogoutResult> {
  let response: Response;
  try {
    response = await fetcher("/api/auth/logout", { method: "POST", credentials: "same-origin", headers: { Accept: "application/json" } });
  } catch {
    return "network-failure";
  }
  if (!response.ok) return "http-failure";
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return "http-failure";
  }
  if (typeof body === "object" && body !== null && !Array.isArray(body) && Object.keys(body).length === 1 && "success" in body && body.success === true) return "success";
  return "http-failure";
}
