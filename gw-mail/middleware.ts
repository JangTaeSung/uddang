import { NextResponse } from "next/server";

export function middleware() {
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/mails", "/mails/:path*", "/api/mails", "/api/mails/:path*"],
};
