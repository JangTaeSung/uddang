import { requireIdentity } from "../../cursor/identity.js";
import type { MailStage } from "./mails.js";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "private, no-store",
};

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: JSON_HEADERS });
}

export async function viewer(request: Request): Promise<{ owner: string; stage: MailStage } | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return json({ error: "unauthorized" }, 401);
  if ((identity.kind !== "person" && identity.kind !== "key") || !identity.sub) {
    return json({ error: "unauthorized" }, 401);
  }
  return {
    owner: identity.sub,
    stage: identity.stage === "preview" ? "preview" : "production",
  };
}
