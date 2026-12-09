import { handleMail } from "../../../../src/lib/mail-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type MailContext = { params: Promise<{ path?: string[] }> };

export async function GET(request: Request, context: MailContext) {
  const { path } = await context.params;
  return handleMail(request, path);
}

export async function POST(request: Request, context: MailContext) {
  const { path } = await context.params;
  return handleMail(request, path);
}

export async function PATCH(request: Request, context: MailContext) {
  const { path } = await context.params;
  return handleMail(request, path);
}

export async function DELETE(request: Request, context: MailContext) {
  const { path } = await context.params;
  return handleMail(request, path);
}
