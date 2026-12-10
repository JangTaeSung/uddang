import { json, viewer } from "./gate";
import { insertMails, listMails, parseBatch, removeMail, setDeleted, setFlags } from "./mails";

export function safeDetail(error: unknown): string {
  const raw = error instanceof Error ? error.message : "unknown";
  return raw
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "postgres://redacted")
    .replace(/\b(password|pwd)=([^\s&]+)/gi, "$1=redacted")
    .replace(/DATABASE_URL=\S+/gi, "DATABASE_URL=redacted")
    .slice(0, 200);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function handleMail(request: Request, path: string[] | undefined): Promise<Response> {
  const who = await viewer(request);
  if (who instanceof Response) return who;
  const parts = path ?? [];
  try {
    if (request.method === "GET" && parts.length === 0) {
      return json({ storage: "server", mails: await listMails(who.owner, who.stage) });
    }
    if (request.method === "POST" && parts.length === 0) {
      let payload: unknown;
      try {
        payload = JSON.parse(await request.text());
      } catch {
        return json({ error: "invalid" }, 400);
      }
      const mails = parseBatch(payload);
      if (!mails) return json({ error: "invalid" }, 400);
      const result = await insertMails(who.owner, who.stage, mails);
      return json({ storage: "server", added: result.added, duplicates: result.duplicates });
    }
    if (parts.length === 1) {
      const id = parts[0];
      if (!UUID.test(id)) return json({ error: "invalid", detail: "메일 id 형식이 아닙니다." }, 400);
      if (request.method === "PATCH") {
        let payload: unknown;
        try {
          payload = await request.json();
        } catch {
          return json({ error: "invalid" }, 400);
        }
        if (!payload || typeof payload !== "object") return json({ error: "invalid" }, 400);
        const body = payload as { handled?: unknown; replied?: unknown; held?: unknown; deleted?: unknown };
        const hasFlags = typeof body.handled === "boolean" && typeof body.replied === "boolean" && typeof body.held === "boolean";
        const hasDeleted = typeof body.deleted === "boolean";
        if (!hasFlags && !hasDeleted) return json({ error: "invalid" }, 400);
        if (hasFlags) {
          const updated = await setFlags(who.owner, who.stage, id, body.handled as boolean, body.replied as boolean, body.held as boolean);
          if (!updated) return json({ error: "missing" }, 404);
        }
        if (hasDeleted) {
          const updated = await setDeleted(who.owner, who.stage, id, body.deleted as boolean);
          if (!updated) return json({ error: "missing", detail: "이 계정의 보관에서 해당 메일을 찾지 못했습니다." }, 404);
        }
        return json({
          storage: "server",
          id,
          ...(hasFlags ? { handled: body.handled, replied: body.replied, held: body.held } : {}),
          ...(hasDeleted ? { deleted: body.deleted } : {}),
        });
      }
      if (request.method === "DELETE") {
        const removed = await removeMail(who.owner, who.stage, id);
        if (!removed) return json({ error: "missing", detail: "이 계정의 보관에서 해당 메일을 찾지 못했습니다." }, 404);
        return json({ storage: "server", id });
      }
    }
  } catch (error) {
    return json({ error: "unavailable", detail: safeDetail(error) }, 500);
  }
  return json({ error: "missing" }, 404);
}
