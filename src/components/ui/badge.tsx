import { cn } from "@/lib/utils";

export type BadgeTone =
  | "neutral"
  | "navy"
  | "orange"
  | "success"
  | "warning"
  | "danger"
  | "info";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-canvas text-muted ring-line",
  navy: "bg-navy-100/60 text-navy ring-navy-100",
  orange: "bg-orange-50 text-orange-700 ring-orange-200/70",
  success: "bg-success/10 text-success ring-success/20",
  warning: "bg-warning/10 text-[#9a6a12] ring-warning/25",
  danger: "bg-danger/10 text-danger ring-danger/20",
  info: "bg-[#eaf2fb] text-[#1d5f9e] ring-[#cfe2f5]",
};

export function Badge({
  tone = "neutral",
  children,
  className,
  dot = false,
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ring-1 ring-inset",
        tones[tone],
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

export type StatusKey =
  | "draft"
  | "submitted"
  | "pending"
  | "underReview"
  | "approved"
  | "rejected"
  | "returned"
  | "posted"
  | "paid"
  | "received"
  | "reversed"
  | "cancelled"
  | "expired"
  | "active"
  | "inactive"
  | "verified"
  | "reviewed"
  | "archived"
  | "renewed"
  | "terminated"
  | "operational"
  | "underMaintenance"
  | "outOfService"
  | "retired"
  | "completed";

const statusTones: Record<StatusKey, BadgeTone> = {
  draft: "neutral",
  submitted: "info",
  pending: "warning",
  underReview: "info",
  approved: "success",
  rejected: "danger",
  returned: "orange",
  posted: "navy",
  paid: "success",
  received: "success",
  reversed: "danger",
  cancelled: "neutral",
  expired: "danger",
  active: "success",
  inactive: "neutral",
  verified: "success",
  reviewed: "info",
  archived: "neutral",
  renewed: "navy",
  terminated: "danger",
  operational: "success",
  underMaintenance: "warning",
  outOfService: "danger",
  retired: "neutral",
  completed: "success",
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: StatusKey;
  label: string;
  className?: string;
}) {
  return (
    <Badge tone={statusTones[status]} dot className={className}>
      {label}
    </Badge>
  );
}
