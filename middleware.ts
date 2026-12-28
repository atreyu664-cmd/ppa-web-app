import { NextResponse, type NextRequest } from "next/server";

/**
 * The onboarding portal can be served on its own subdomain (onboarding.<domain>) from this same app.
 * On that subdomain the bare address opens the portal's front page, not the assessment's home page.
 * Every other address behaves the same on both subdomains.
 */
export function middleware(request: NextRequest) {
  const host = (request.headers.get("host") || "").toLowerCase();
  const firstLabel = host.split(".")[0];
  if ((firstLabel === "onboarding" || firstLabel === "onboard") && request.nextUrl.pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/onboard";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/"] };
