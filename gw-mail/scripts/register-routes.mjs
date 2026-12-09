import { readFile, writeFile } from "node:fs/promises";

const manifestPath = ".next/routes-manifest.json";
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

function exact(page) {
  const body = page.slice(1).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return {
    page,
    regex: `^/${body}(?:/)?$`,
    routeKeys: {},
    namedRegex: `^/${body}(?:/)?$`,
  };
}

const needed = ["/", "/mails", "/api/mails"];
manifest.staticRoutes = (manifest.staticRoutes ?? []).filter((route) => !needed.includes(route.page));
const present = new Set((manifest.dynamicRoutes ?? []).map((route) => route.page));
for (const page of needed) {
  if (!present.has(page)) manifest.dynamicRoutes.push(exact(page));
}
await writeFile(manifestPath, JSON.stringify(manifest));
