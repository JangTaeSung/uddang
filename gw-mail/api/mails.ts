import { requireIdentity } from "../cursor/identity.js";
import "../src/lib/db.js";
import { handleMail, safeDetail } from "../src/lib/mail-http.js";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return run(request, []);
}

export async function POST(request: Request) {
  return run(request, []);
}

async function run(request: Request, path: string[]) {
  try {
    const identity = await requireIdentity(request);
    if (identity instanceof Response) return identity;
    return await handleMail(request, path);
  } catch (error) {
    return Response.json(
      { error: "unavailable", detail: safeDetail(error) },
      { status: 500, headers: { "cache-control": "private, no-store" } },
    );
  }
}
