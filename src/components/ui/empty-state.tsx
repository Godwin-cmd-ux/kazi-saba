import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      {Icon ? (
        <span className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-canvas text-muted">
          <Icon className="h-5 w-5" aria-hidden />
        </span>
      ) : null}
      <p className="text-[14px] font-semibold text-navy">{title}</p>
      {body ? <p className="mt-1 max-w-md text-[12.5px] leading-5 text-muted">{body}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
