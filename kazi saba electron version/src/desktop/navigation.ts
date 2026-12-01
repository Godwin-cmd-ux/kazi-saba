export type NavigationDecision = "allow" | "external" | "block";

function parse(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

export function isSameOrigin(candidate: string, websiteUrl: string): boolean {
  const target = parse(candidate);
  const site = parse(websiteUrl);
  if (!target || !site) return false;
  return target.protocol === site.protocol && target.host === site.host;
}

/**
 * Navigation policy for the desktop window.
 *
 * - The KAZI SABA site (same origin, any path) loads inside the window.
 * - Other http(s) links open in the user's browser instead of replacing the
 *   authenticated application.
 * - Everything else (file:, data:, javascript:, custom schemes) is blocked.
 */
export function navigationDecision(rawUrl: string, websiteUrl: string): NavigationDecision {
  const target = parse(rawUrl);
  if (!target) return "block";
  if (isSameOrigin(rawUrl, websiteUrl)) return "allow";
  if (target.protocol === "https:" || target.protocol === "http:") return "external";
  return "block";
}

/** Only http(s) URLs may be handed to the operating system. */
export function externalUrlAllowed(rawUrl: string): boolean {
  const target = parse(rawUrl);
  return target?.protocol === "https:" || target?.protocol === "http:";
}
