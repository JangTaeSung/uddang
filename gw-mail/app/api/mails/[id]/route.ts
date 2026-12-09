import { handleMail } from "../../../../src/lib/mail-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type MailContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: MailContext) {
  const { id } = await context.params;
  return handleMail(request, [id]);
}

export async function DELETE(request: Request, context: MailContext) {
  const { id } = await context.params;
  return handleMail(request, [id]);
}
