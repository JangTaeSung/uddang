import { inboxHtml } from "../src/lib/inbox-html";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(inboxHtml, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
