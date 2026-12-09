import { requireIdentity } from "../../cursor/identity.js";
import "../../src/lib/db.js";
import { handleMail, safeDetail } from "../../src/lib/mail-http.js";

export const runtime = "nodejs";

export async function PATCH(request: Request) {
  return run(request);
}

export async function DELETE(request: Request) {
  return run(request);
}

async function run(request: Request) {
  try {
    const identity = await requireIdentity(request);
    if (identity instanceof Response) return identity;
    const id = decodeURIComponent(new URL(request.url).pathname.split("/").filter(Boolean).at(-1) ?? "");
    return await handleMail(request, [id]);
  } catch (error) {
    return Response.json(
      { error: "unavailable", detail: safeDetail(error) },
      { status: 500, headers: { "cache-control": "private, no-store" } },
    );
  }
}
