import { jwtVerify } from "jose";
import { NextResponse, type NextRequest } from "next/server";

const ADMIN_COOKIE_NAME = "ukd_admin_session";

async function hasValidSession(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value;
  const secret = (process.env.ADMIN_SESSION_SECRET || "").trim();
  if (!token || secret.length < 32) return false;

  try {
    const key = new TextEncoder().encode(secret);
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    return payload.role === "admin" && typeof payload.sub === "string" && payload.sub.length > 0;
  } catch {
    return false;
  }
}

function safeAdminNextPath(pathname: string, search: string): string {
  const candidate = `${pathname}${search}`;
  if (candidate.startsWith("/admin") && !candidate.startsWith("//")) {
    return candidate;
  }
  return "/admin";
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isLoginPage = pathname === "/admin/login";
  const isLoginApi = pathname === "/api/admin/login";
  const isApiRoute = pathname.startsWith("/api/admin");

  if (isLoginApi) {
    return NextResponse.next();
  }

  const authenticated = await hasValidSession(request);

  if (isLoginPage) {
    if (authenticated) {
      return NextResponse.redirect(new URL("/admin", request.url));
    }
    return NextResponse.next();
  }

  if (!authenticated) {
    if (isApiRoute) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/admin/login", request.url);
    loginUrl.searchParams.set("next", safeAdminNextPath(pathname, search));
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
