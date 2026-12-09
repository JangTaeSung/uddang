import { requireIdentity } from "../../cursor/identity";
import { sql } from "../../src/lib/db";
import { removeMail, setFlags } from "../../src/lib/mails";
import { handleMail } from "../../src/lib/mail-http";

export const runtime = "nodejs";

export async function PATCH(request: Request) {
  return answer(request);
}

export async function DELETE(request: Request) {
  return answer(request);
}

async function answer(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  void sql;
  void removeMail;
  void setFlags;
  const id = decodeURIComponent(new URL(request.url).pathname.split("/").filter(Boolean).at(-1) ?? "");
  return handleMail(request, [id]);
}
