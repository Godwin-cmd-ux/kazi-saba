import {
  loadSessionWithExpiryFromToken,
  type SessionUser,
  type SessionWithExpiry,
} from "@/lib/auth/session";
import { SESSION_COOKIE } from "@/lib/constants";

function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

function cookieToken(request: Request): string | null {
  const cookie = request.headers.get("cookie");
  if (!cookie) return null;
  for (const part of cookie.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return rest.join("=") || null;
  }
  return null;
}

/**
 * Authenticates a desktop request without trusting any local state. The
 * desktop main process forwards the existing session JWT (read from its
 * Electron session cookie jar) as a Bearer token; browser requests may still
 * use the HttpOnly cookie.
 *
 * Passwords are never stored or accepted here.
 */
export async function authenticateDesktopRequest(request: Request): Promise<SessionUser | null> {
  return (await authenticateDesktopSession(request))?.user ?? null;
}

/**
 * Same authentication, plus the server-side session expiry. The desktop uses
 * this to bound its offline session cache; the expiry always comes from the
 * server database, never from client-supplied data.
 */
export async function authenticateDesktopSession(
  request: Request,
): Promise<SessionWithExpiry | null> {
  const token = bearerToken(request) ?? cookieToken(request);
  if (!token) return null;
  try {
    return await loadSessionWithExpiryFromToken(token);
  } catch {
    return null;
  }
}

export function noStoreHeaders(): Record<string, string> {
  return { "Cache-Control": "private, no-store" };
}
