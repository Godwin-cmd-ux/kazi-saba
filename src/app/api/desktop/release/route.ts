import {
  absoluteReleaseUrl,
  DESKTOP_RELEASE_CHANNEL,
  DESKTOP_RELEASE_PLATFORM,
  latestDesktopRelease,
  publicOrigin,
} from "@/lib/desktop/release";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * The desktop client's update feed.
 *
 * Public and read-only: it only exposes a version, its notes and a download
 * location, nothing about a company or a user. The client asks for this on
 * launch and compares the answer with its own version.
 */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const platform = url.searchParams.get("platform") === DESKTOP_RELEASE_PLATFORM
    ? DESKTOP_RELEASE_PLATFORM
    : DESKTOP_RELEASE_PLATFORM;
  const channel = url.searchParams.get("channel") === "beta" ? "beta" : DESKTOP_RELEASE_CHANNEL;

  let release;
  try {
    release = await latestDesktopRelease(platform, channel);
  } catch {
    // The client treats any non-manifest answer as "try again later"; it never
    // blocks the application on a failed update check.
    return Response.json({ error: "The release registry is unavailable." }, { status: 503 });
  }

  if (!release) return Response.json({ error: "No release published." }, { status: 404 });

  return Response.json(
    {
      version: release.version,
      notes: release.notes,
      mandatory: release.mandatory,
      sha256: release.sha256,
      bytes: release.bytes,
      fileName: release.fileName,
      url: absoluteReleaseUrl(release.url, publicOrigin(request)),
      publishedAt: release.publishedAt,
    },
    {
      headers: {
        "cache-control": "public, max-age=60, stale-while-revalidate=300",
        "x-content-type-options": "nosniff",
      },
    },
  );
}
