import { handleMail } from "../../../src/lib/mail-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return handleMail(request, []);
}

export function POST(request: Request) {
  return handleMail(request, []);
}
