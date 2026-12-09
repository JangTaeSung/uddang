import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import next from "next";

const port = Number(process.env.PORT || 3000);
const hostname = "0.0.0.0";
const app = next({ dev: false, hostname, port });
const handle = app.getRequestHandler();
const home = await readFile(new URL("./index.html", import.meta.url));

await app.prepare();
createServer((req, res) => {
  const path = (req.url || "/").split("?")[0];
  if (req.method === "GET" && (path === "/" || path === "/index.html")) {
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    });
    res.end(home);
    return;
  }
  handle(req, res);
}).listen(port, hostname);
