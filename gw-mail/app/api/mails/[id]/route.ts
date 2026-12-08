import { databaseUrl } from "../../../../src/lib/db";
import { json, viewer } from "../../../../src/lib/gate";
import { removeMail, setFlags } from "../../../../src/lib/mails";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!databaseUrl) return json({ storage: "browser" }, 409);
  const who = await viewer(request);
  if (who instanceof Response) return who;
  const { id } = await context.params;
  if (!UUID.test(id)) return json({ error: "invalid" }, 400);
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "invalid" }, 400);
  }
  if (!payload || typeof payload !== "object") return json({ error: "invalid" }, 400);
  const body = payload as { handled?: unknown; replied?: unknown };
  if (typeof body.handled !== "boolean" || typeof body.replied !== "boolean") {
    return json({ error: "invalid" }, 400);
  }
  try {
    const updated = await setFlags(who.owner, who.stage, id, body.handled, body.replied);
    if (!updated) return json({ error: "missing" }, 404);
    return json({ storage: "server", id, handled: body.handled, replied: body.replied });
  } catch {
    return json({ error: "unavailable" }, 500);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!databaseUrl) return json({ storage: "browser" }, 409);
  const who = await viewer(request);
  if (who instanceof Response) return who;
  const { id } = await context.params;
  if (!UUID.test(id)) return json({ error: "invalid" }, 400);
  try {
    const removed = await removeMail(who.owner, who.stage, id);
    if (!removed) return json({ error: "missing" }, 404);
    return json({ storage: "server", id });
  } catch {
    return json({ error: "unavailable" }, 500);
  }
}
