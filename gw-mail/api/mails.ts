import { requireIdentity } from "../cursor/identity";
import { sql } from "../src/lib/db";
import { insertMails, listMails, parseBatch } from "../src/lib/mails";
import { handleMail } from "../src/lib/mail-http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return answer(request, []);
}

export async function POST(request: Request) {
  return answer(request, []);
}

async function answer(request: Request, path: string[]) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  void sql;
  void listMails;
  void insertMails;
  void parseBatch;
  return handleMail(request, path);
}
