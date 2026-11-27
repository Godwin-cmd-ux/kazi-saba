import Link from "next/link";
import { Info } from "lucide-react";
import type { Dictionary } from "@/i18n";

export function SignupForm({ labels }: { labels: Dictionary["auth"]["signup"] }) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight text-navy">{labels.title}</h1>
        <p className="mt-1.5 text-body text-muted">{labels.subtitle}</p>
      </div>

      <div className="flex items-start gap-2.5 rounded-lg bg-navy-100/40 px-3.5 py-3 text-[12.5px] leading-5 text-navy">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-navy-600" aria-hidden />
        <span>{labels.note}</span>
      </div>

      <p className="text-center text-[13px] text-muted">
        {labels.haveAccount}{" "}
        <Link href="/login" className="font-semibold text-orange-700 underline-offset-4 hover:underline">
          {labels.signIn}
        </Link>
      </p>
    </div>
  );
}
