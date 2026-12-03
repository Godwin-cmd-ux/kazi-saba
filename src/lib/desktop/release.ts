import { prisma } from "@/lib/db";

/**
 * Desktop update registry.
 *
 * Every released build of the Windows client is one `DesktopRelease` row. The
 * client compares its own version with the newest published row; the website
 * needs no deployment and no code change to ship an update.
 */

export const DESKTOP_RELEASE_CHANNEL = "stable";
export const DESKTOP_RELEASE_PLATFORM = "win32-x64";

/** `1.2.3` → `[1, 2, 3]`; anything else is rejected rather than guessed. */
export function parseAppVersion(raw: string): number[] | null {
  const base = raw.trim().replace(/^v/i, "").split(/[-+]/)[0];
  if (!base) return null;
  const parts = base.split(".");
  if (parts.length > 4) return null;
  const numbers: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,6}$/.test(part)) return null;
    numbers.push(Number(part));
  }
  while (numbers.length < 3) numbers.push(0);
  return numbers;
}

/** Negative when `a` is older, positive when it is newer, 0 when equal. */
export function compareAppVersions(a: string, b: string): number {
  const left = parseAppVersion(a) ?? [0, 0, 0];
  const right = parseAppVersion(b) ?? [0, 0, 0];
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const one = left[index] ?? 0;
    const other = right[index] ?? 0;
    if (one !== other) return one < other ? -1 : 1;
  }
  return 0;
}

export type DesktopReleaseManifest = {
  version: string;
  notes: string | null;
  mandatory: boolean;
  sha256: string;
  bytes: number;
  fileName: string;
  url: string;
  publishedAt: string | null;
};

/**
 * Newest published row for a platform/channel, compared as versions (not as
 * strings, where `1.10.0` would sort below `1.9.0`).
 */
export async function latestDesktopRelease(
  platform: string,
  channel: string,
): Promise<DesktopReleaseManifest | null> {
  const rows = await prisma.desktopRelease.findMany({
    where: { platform, channel, publishedAt: { not: null } },
    orderBy: { publishedAt: "desc" },
    take: 25,
  });
  if (rows.length === 0) return null;
  const newest = rows.reduce((best, row) =>
    compareAppVersions(row.version, best.version) > 0 ? row : best,
  );
  return {
    version: newest.version,
    notes: newest.notes,
    mandatory: newest.mandatory,
    sha256: newest.sha256,
    bytes: newest.bytes,
    fileName: newest.fileName,
    url: newest.downloadUrl,
    publishedAt: newest.publishedAt ? newest.publishedAt.toISOString() : null,
  };
}

function isRoutableHost(hostname: string): boolean {
  if (!hostname) return false;
  if (hostname === "0.0.0.0" || hostname === "::" || hostname === "localhost") return false;
  if (/^127\./.test(hostname) || hostname === "::1" || hostname === "[::1]") return false;
  return true;
}

/**
 * The origin a client outside the hosting network can actually reach.
 *
 * Behind Render the request URL carries the internal bind address
 * (`0.0.0.0:10000`), so the public URL is taken from APP_URL, then from the
 * proxy's forwarding headers, then from the Host header.
 */
export function publicOrigin(request: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {
      // Fall through to the request headers.
    }
  }

  const first = (header: string | null): string =>
    (header ?? "").split(",")[0]?.trim() ?? "";
  const forwardedHost = first(request.headers.get("x-forwarded-host"));
  const forwardedProto = first(request.headers.get("x-forwarded-proto"));
  const host = forwardedHost || first(request.headers.get("host"));
  const url = new URL(request.url);

  if (host) {
    const hostname = host.replace(/^\[/, "").split("]")[0].split(":")[0];
    if (isRoutableHost(hostname)) {
      const proto = forwardedProto === "http" || forwardedProto === "https"
        ? forwardedProto
        : url.protocol.replace(":", "");
      return `${proto}://${host}`;
    }
  }

  return url.origin;
}

/** Resolves a stored download location against the public origin. */
export function absoluteReleaseUrl(downloadUrl: string, origin: string): string {
  if (/^https?:\/\//i.test(downloadUrl)) return downloadUrl;
  const path = downloadUrl.startsWith("/") ? downloadUrl : `/${downloadUrl}`;
  return new URL(path, origin).toString();
}
