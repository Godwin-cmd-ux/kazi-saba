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
import { getDictionary } from "@/lib/locale";

export default async function LandingPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), getSessionUser()]);

  return (
    <div className="min-h-screen bg-white">
      <LandingNavbar t={t} locale={locale} signedIn={Boolean(user)} />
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
