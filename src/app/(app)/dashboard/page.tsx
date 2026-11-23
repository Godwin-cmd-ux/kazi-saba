import type { Metadata } from "next";
import Link from "next/link";
import {
  FlaskConical,
  Gem,
  History,
  Landmark,
  ShieldCheck,
  ShoppingCart,
  Users2,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { canAccessDepartment } from "@/lib/rbac";
import { formatDate, formatDateTime } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.dashboard.title };
}

export default async function DashboardPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  const activity = await prisma.auditLog.findMany({
    where: { actorId: user.id },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, action: true, description: true, createdAt: true },
  });

  const today = formatDate(new Date(), locale === "sw" ? "sw-TZ" : "en-GB");
  const roleLabel =
    user.roles.map((role) => (locale === "sw" ? role.nameSw : role.name)).join(", ") || "—";
  const initials = user.fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  const workspaces: {
    code: "MGMT" | "ENG" | "FIN" | "CHEM" | "PMU" | "GOLD";
    title: string;
    body: string;
    icon: LucideIcon;
  }[] = [
    {
      code: "MGMT",
      title: t.dashboard.modules.management,
      body: t.landing.departments.managementBody,
      icon: Users2,
    },
    {
      code: "ENG",
      title: t.dashboard.modules.engineering,
      body: t.landing.departments.engineeringBody,
      icon: Wrench,
    },
    {
      code: "FIN",
      title: t.dashboard.modules.finance,
      body: t.landing.departments.financeBody,
      icon: Landmark,
    },
    {
      code: "CHEM",
      title: t.dashboard.modules.chemicals,
      body: t.landing.departments.chemicalsBody,
      icon: FlaskConical,
    },
    {
      code: "PMU",
      title: t.dashboard.modules.procurement,
      body: t.landing.departments.procurementBody,
      icon: ShoppingCart,
    },
    {
      code: "GOLD",
      title: t.dashboard.modules.gold,
      body: t.landing.departments.goldBody,
      icon: Gem,
    },
  ];

  const delivery = [
    { key: "foundation", label: t.dashboard.modules.foundation, status: t.dashboard.complete, tone: "success" as const },
    { key: "management", label: t.dashboard.modules.management, status: t.dashboard.complete, tone: "success" as const },
    { key: "engineering", label: t.dashboard.modules.engineering, status: t.dashboard.complete, tone: "success" as const },
    { key: "finance", label: t.dashboard.modules.finance, status: t.dashboard.complete, tone: "success" as const },
    { key: "chemicals", label: t.dashboard.modules.chemicals, status: t.dashboard.complete, tone: "success" as const },
    { key: "procurement", label: t.dashboard.modules.procurement, status: t.dashboard.complete, tone: "success" as const },
    { key: "gold", label: t.dashboard.modules.gold, status: t.dashboard.complete, tone: "success" as const },
    { key: "shared", label: t.dashboard.modules.shared, status: t.dashboard.complete, tone: "success" as const },
  ];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">{t.dashboard.foundationBadge}</p>
          <h1 className="mt-2 page-title">
            {t.dashboard.welcome}, {user.fullName}
          </h1>
          <p className="mt-1.5 text-body text-muted">
            {today} · <span className="font-medium text-navy">{roleLabel}</span>
          </p>
        </div>
        <Badge tone="success" dot className="w-fit">
          {t.dashboard.sessionLabel}
        </Badge>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <section className="card">
            <div className="flex flex-col gap-1 border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.dashboard.modulesTitle}</h2>
              <p className="text-[12.5px] leading-5 text-muted">{t.dashboard.modulesBody}</p>
            </div>
            <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
              {workspaces.map((workspace) => {
                const Icon = workspace.icon;
                const hasAccess = canAccessDepartment(user, workspace.code);
                const shipped =
                  workspace.code === "MGMT" ||
                  workspace.code === "ENG" ||
                  workspace.code === "FIN" ||
                  workspace.code === "CHEM" ||
                  workspace.code === "PMU" ||
                  workspace.code === "GOLD";
                const linked = hasAccess && shipped;
                const href =
                  workspace.code === "MGMT"
                    ? "/management"
                    : workspace.code === "ENG"
                      ? "/engineering"
                      : workspace.code === "FIN"
                        ? "/finance"
                        : workspace.code === "CHEM"
                          ? "/chemicals"
                          : workspace.code === "PMU"
                            ? "/procurement"
                            : "/gold";
                const body = (
                  <div className="rounded-xl border border-line bg-white p-4 transition-colors hover:border-navy-200">
                    <div className="flex items-start gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-canvas text-navy">
                        <Icon className="h-[18px] w-[18px]" aria-hidden />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-[13.5px] font-semibold leading-5 text-navy">{workspace.title}</h3>
                        <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-5 text-muted">{workspace.body}</p>
                      </div>
                    </div>
                    <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-line/70 pt-3">
                      <Badge tone={hasAccess ? "success" : "neutral"} dot>
                        {hasAccess ? t.dashboard.accessGranted : t.dashboard.noAccess}
                      </Badge>
                      <Badge tone={shipped ? "success" : "orange"}>
                        {shipped ? t.dashboard.complete : t.dashboard.inDevelopment}
                      </Badge>
                    </div>
                  </div>
                );
                return linked ? (
                  <Link key={workspace.code} href={href} className="block">
                    {body}
                  </Link>
                ) : (
                  <div key={workspace.code}>{body}</div>
                );
              })}
            </div>
          </section>

          <section className="card">
            <div className="flex flex-col gap-1 border-b border-line px-5 py-4 sm:px-6">
              <h2 className="section-title">{t.dashboard.deliveryTitle}</h2>
              <p className="text-[12.5px] leading-5 text-muted">{t.dashboard.deliveryBody}</p>
            </div>
            <ul className="divide-y divide-line px-5 sm:px-6">
              {delivery.map((item) => (
                <li key={item.key} className="flex items-center justify-between gap-4 py-2.5">
                  <span className="flex items-center gap-2.5 text-[13px] text-ink">
                    <span className="h-1.5 w-1.5 rounded-full bg-line" aria-hidden />
                    {item.label}
                  </span>
                  <Badge tone={item.tone}>{item.status}</Badge>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="space-y-5">
          <section className="card card-pad">
            <h2 className="section-title">{t.dashboard.accessTitle}</h2>
            <div className="mt-4 flex items-center gap-3">
              <span className="grid h-12 w-12 place-items-center rounded-full bg-navy text-[14px] font-bold text-white">
                {initials}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[14px] font-semibold text-navy">{user.fullName}</p>
                <p className="truncate text-[12px] text-muted">{user.email}</p>
              </div>
            </div>

            <dl className="mt-4 space-y-2 rounded-lg bg-canvas/70 p-3 text-[12px]">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{t.dashboard.departmentLabel}</dt>
                <dd className="text-right font-medium text-ink">
                  {user.department ? (locale === "sw" ? user.department.nameSw : user.department.name) : "—"}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{t.dashboard.roleLabel}</dt>
                <dd className="text-right font-medium text-ink">{roleLabel}</dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-muted">{t.dashboard.permissionsLabel}</dt>
                <dd className="font-medium text-ink">{user.permissions.length}</dd>
              </div>
            </dl>

            <details className="mt-4 rounded-lg border border-line px-3.5 py-3">
              <summary className="cursor-pointer list-none text-[12.5px] font-semibold text-navy">
                {t.dashboard.permissionsTitle}
              </summary>
              <p className="mt-1 text-[11.5px] text-muted">{t.dashboard.permissionsHint}</p>
              <div className="mt-2.5 flex max-h-48 flex-wrap gap-1.5 overflow-y-auto scrollbar-thin">
                {user.permissions.length === 0 ? (
                  <span className="text-[11.5px] text-muted">{t.dashboard.noPermissions}</span>
                ) : (
                  user.permissions.map((permission) => (
                    <span
                      key={permission}
                      className="rounded-md bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-navy-700 ring-1 ring-line"
                    >
                      {permission}
                    </span>
                  ))
                )}
              </div>
            </details>
          </section>

          <section className="card">
            <div className="border-b border-line px-5 py-4">
              <h2 className="section-title">{t.dashboard.activityTitle}</h2>
              <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.dashboard.activityBody}</p>
            </div>
            {activity.length === 0 ? (
              <div className="flex flex-col items-center px-5 py-8 text-center">
                <History className="h-6 w-6 text-muted/50" aria-hidden />
                <p className="mt-2 text-[12.5px] text-muted">{t.dashboard.activityEmpty}</p>
              </div>
            ) : (
              <ul className="divide-y divide-line px-5">
                {activity.map((event) => (
                  <li key={event.id} className="flex gap-3 py-3">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-600/70" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-medium text-ink">{event.description}</p>
                      <p className="mt-0.5 font-mono text-[10.5px] text-muted">
                        {event.action} · {formatDateTime(event.createdAt, locale === "sw" ? "sw-TZ" : "en-GB")}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card card-pad">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-success/10 text-success">
                <ShieldCheck className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <div>
                <h2 className="text-[13.5px] font-semibold text-navy">{t.dashboard.securityTitle}</h2>
                <p className="mt-1 text-[12px] leading-5 text-muted">{t.dashboard.securityBody}</p>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
