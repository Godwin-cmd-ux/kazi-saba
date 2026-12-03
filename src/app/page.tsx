import { CallToAction } from "@/components/landing/cta";
import { Capabilities } from "@/components/landing/capabilities";
import { Compliance } from "@/components/landing/compliance";
import { Departments } from "@/components/landing/departments";
import { Hero } from "@/components/landing/hero";
import { LandingFooter } from "@/components/landing/landing-footer";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { Metrics } from "@/components/landing/metrics";
import { Workflow } from "@/components/landing/workflow";
import { getSessionUser } from "@/lib/auth/session";
import {
  DESKTOP_RELEASE_CHANNEL,
  DESKTOP_RELEASE_PLATFORM,
  latestDesktopRelease,
} from "@/lib/desktop/release";
import { getDictionary } from "@/lib/locale";

/** Latest installer link for the navbar; never blocks the page if it fails. */
async function desktopDownload(): Promise<{ href: string; version: string } | null> {
  try {
    const release = await latestDesktopRelease(DESKTOP_RELEASE_PLATFORM, DESKTOP_RELEASE_CHANNEL);
    if (!release) return null;
    const href = /^https?:/i.test(release.url)
      ? release.url
      : release.url.includes("version=")
        ? release.url
        : `/api/desktop/release/file?version=${encodeURIComponent(release.version)}`;
    return { href, version: release.version };
  } catch {
    return null;
  }
}

export default async function LandingPage() {
  const [{ t, locale }, user, download] = await Promise.all([
    getDictionary(),
    getSessionUser(),
    desktopDownload(),
  ]);

  return (
    <div className="min-h-screen bg-white">
      <LandingNavbar t={t} locale={locale} signedIn={Boolean(user)} download={download} />
      <main>
        <Hero t={t} />
        <Metrics t={t} />
        <Departments t={t} />
        <Capabilities t={t} />
        <Workflow t={t} />
        <Compliance t={t} />
        <CallToAction t={t} />
      </main>
      <LandingFooter t={t} locale={locale} />
    </div>
  );
}
