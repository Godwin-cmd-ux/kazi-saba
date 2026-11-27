import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { SESSION_COOKIE } from "@/lib/constants";

const secret = new TextEncoder().encode(process.env.AUTH_SECRET ?? "");

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(SESSION_COOKIE)?.value;

  let authenticated = false;
  if (token && process.env.AUTH_SECRET) {
    try {
      await jwtVerify(token, secret);
      authenticated = true;
    } catch {
      authenticated = false;
    }
  }

  const isAuthRoute = pathname === "/login" || pathname === "/signup";

  if (!authenticated && !isAuthRoute) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/management/:path*",
    "/engineering/:path*",
    "/finance/:path*",
    "/chemicals/:path*",
    "/procurement/:path*",
    "/gold/:path*",
    "/system/:path*",
    "/workflows/:path*",
    "/login",
    "/signup",
  ],
};
