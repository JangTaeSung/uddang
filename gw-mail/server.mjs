import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import next from "next";

const port = Number(process.env.PORT || 3000);
const app = next({ dev: false, hostname: "0.0.0.0", port });
const handle = app.getRequestHandler();

await app.prepare();
createServer((req, res) => {
  handle(req, res);
}).listen(port, "0.0.0.0");
