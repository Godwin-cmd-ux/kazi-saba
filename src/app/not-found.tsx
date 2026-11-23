import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { buttonClasses } from "@/components/ui/button";
import { getDictionary } from "@/lib/locale";

export default async function NotFound() {
  const { t } = await getDictionary();
  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-6">
      <div className="w-full max-w-md rounded-2xl border border-line bg-white p-8 text-center shadow-card">
        <div className="flex justify-center">
          <Logo />
        </div>
        <p className="mt-8 text-[11px] font-bold uppercase tracking-[0.18em] text-orange-600">404</p>
        <h1 className="mt-2 text-[22px] font-bold text-navy">{t.landing.notFoundTitle}</h1>
        <p className="mt-2 text-[13.5px] leading-6 text-muted">{t.landing.notFoundBody}</p>
        <Link href="/" className={buttonClasses({ className: "mt-6" })}>
          {t.common.backHome}
        </Link>
      </div>
    </main>
  );
}
