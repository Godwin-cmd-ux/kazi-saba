"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Printer } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";

export function PrintReportButton({ label }: { label: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (searchParams.get("print") !== "1") return;
    const timer = window.setTimeout(() => window.print(), 350);
    return () => window.clearTimeout(timer);
  }, [searchParams]);

  function printReport() {
    if (searchParams.get("print") === "1") {
      window.print();
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    params.set("print", "1");
    window.open(`${pathname}?${params.toString()}`, "_blank", "noopener,noreferrer");
  }

  return (
    <button type="button" onClick={printReport} className={buttonClasses({ variant: "secondary" })}>
      <Printer className="h-4 w-4" aria-hidden />
      {label}
    </button>
  );
}

export function ReportPrintHeader({
  title,
  period,
  filters = [],
}: {
  title: string;
  period?: string;
  filters?: string[];
}) {
  return (
    <header className="print-only mb-5 hidden border-b-2 border-navy pb-4">
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-orange-700">KAZI SABA COMPANY LIMITED</p>
      <h1 className="mt-2 text-[22px] font-bold text-navy">{title}</h1>
      <p className="mt-1 text-[12px] font-semibold text-ink">{period ?? "Period / Kipindi: All / Zote"}</p>
      {filters.length > 0 ? <p className="mt-1 text-[11px] text-muted">{filters.join(" · ")}</p> : null}
      <p className="mt-1 text-[10px] text-muted" suppressHydrationWarning>
        Generated / Imezalishwa {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Dar_es_Salaam" }).format(new Date())}
      </p>
    </header>
  );
}
