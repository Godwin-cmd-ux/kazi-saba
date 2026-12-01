import type { Session } from "electron";
import type { AuthHeadersProvider } from "../sync/client.js";

export const SESSION_COOKIE_NAME = "ks_session";

/**
 * Reads the existing KAZI SABA session JWT from Electron's persistent cookie
 * jar and forwards it as a Bearer token. The renderer never sees the token,
 * no password is stored, and the backend still validates the session, account
 * status and permissions on every request.
 */
export function createSessionAuthProvider(
  desktopSession: Session,
  websiteUrl: string,
  cookieName: string = SESSION_COOKIE_NAME,
): AuthHeadersProvider {
  const origin = new URL(websiteUrl).origin;
  return async (): Promise<Record<string, string>> => {
    try {
      const cookies = await desktopSession.cookies.get({ url: origin, name: cookieName });
      const value = cookies.find((cookie) => cookie.value)?.value;
      return value ? { Authorization: `Bearer ${value}` } : {};
    } catch {
      return {};
    }
  };
}
