import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const types = {
  ".html": "text/html; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
};

createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
    const relative = normalize(pathname === "/" ? "browser/index.html" : pathname.slice(1));
    if (relative.startsWith("..")) {
      response.writeHead(400).end("Invalid path");
      return;
    }
    const content = await readFile(join(root, relative));
    response.writeHead(200, {
      "Content-Type": types[extname(relative)] ?? "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(content);
  } catch {
    response.writeHead(404).end("Not found");
  }
}).listen(4179, "127.0.0.1", () => {
  process.stdout.write("Device-key POC: http://localhost:4179\n");
});
