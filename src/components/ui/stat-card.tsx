import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  href,
  tone = "navy",
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  hint?: string;
  href?: string;
  tone?: "navy" | "orange" | "success" | "warning" | "danger";
}) {
  const iconTone = {
    navy: "bg-navy-100/70 text-navy",
    orange: "bg-orange-50 text-orange-600",
    success: "bg-success/10 text-success",
    warning: "bg-warning/10 text-[#9a6a12]",
    danger: "bg-danger/10 text-danger",
  }[tone];

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-muted">{label}</p>
          <p className="mt-1.5 text-[24px] font-bold leading-none tracking-tight text-navy">
            {value}
          </p>
        </div>
        <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg", iconTone)}>
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </span>
      </div>
      {hint ? (
        <p className="mt-3 border-t border-line/70 pt-2.5 text-[11.5px] leading-5 text-muted">
          {hint}
        </p>
      ) : null}
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="card block p-4 transition-colors hover:border-navy-200 sm:p-5"
      >
        {body}
      </Link>
    );
  }

  return <article className="card p-4 sm:p-5">{body}</article>;
}
