import { randomBytes } from "node:crypto";
import { getToken } from "next-auth/jwt";
import { NextResponse, type NextRequest } from "next/server";
import { safeAuthCallback } from "@/lib/auth-callback";
import { appOrigin } from "@/lib/auth-config";
import { contentSecurityPolicy } from "@/lib/security-headers";
import { decodeSession } from "@/lib/session-token";

export async function proxy(req: NextRequest) {
  const { pathname, search, origin } = req.nextUrl;
  const base = appOrigin() ?? origin;
  const dashboard = pathname === "/dashboard" || pathname.startsWith("/dashboard/");
  const authPage = pathname === "/login" || pathname === "/register";

  if (dashboard || authPage) {
    const token = await getToken({
      req,
      secret: process.env.NEXTAUTH_SECRET,
      secureCookie: base.startsWith("https:"),
      decode: decodeSession,
    });

    if (dashboard && !token) {
      const url = new URL("/login", base);
      url.searchParams.set("callbackUrl", pathname + search);
      return NextResponse.redirect(url);
    }
    if (pathname.startsWith("/dashboard/admin") && token?.role !== "ADMIN") {
      return NextResponse.redirect(new URL("/dashboard", base));
    }
    if (authPage && token && !req.nextUrl.searchParams.has("error")) {
      const callback = safeAuthCallback(req.nextUrl.searchParams.get("callbackUrl"), base);
      return NextResponse.redirect(new URL(callback ?? "/dashboard", base));
    }
  }

  const policy = contentSecurityPolicy(randomBytes(16).toString("base64"));
  const headers = new Headers(req.headers);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!api/|_next/|vision/|uploads/|.*\\.[a-zA-Z0-9]+$).*)"],
};
