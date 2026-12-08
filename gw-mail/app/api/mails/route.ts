import { databaseUrl } from "../../../src/lib/db";
import { json, viewer } from "../../../src/lib/gate";
import { insertMails, listMails, parseBatch } from "../../../src/lib/mails";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!databaseUrl) return json({ storage: "browser" });
  const who = await viewer(request);
  if (who instanceof Response) return who;
  try {
    const mails = await listMails(who.owner, who.stage);
    return json({ storage: "server", mails });
  } catch {
    return json({ error: "unavailable" }, 500);
  }
}

export async function POST(request: Request) {
  if (!databaseUrl) return json({ storage: "browser" }, 409);
  const length = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(length) && length > 8_000_000) return json({ error: "too_large" }, 413);
  const who = await viewer(request);
  if (who instanceof Response) return who;
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "invalid" }, 400);
  }
  const mails = parseBatch(payload);
  if (!mails) return json({ error: "invalid" }, 400);
  try {
    const result = await insertMails(who.owner, who.stage, mails);
    return json({ storage: "server", added: result.added, duplicates: result.duplicates });
  } catch {
    return json({ error: "unavailable" }, 500);
  }
}
