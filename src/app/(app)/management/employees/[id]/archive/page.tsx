import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Archive, TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ArchiveEmployeeForm } from "@/components/hr/archive-form";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { employeeNumber, formatDay } from "@/lib/hr/format";
import { buttonClasses } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.management.employees.archiveTitle };
}

export default async function ArchiveEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ t, locale }, user, { id }] = await Promise.all([getDictionary(), requireUser(), params]);
  assertPageAccess(user, ["management.employees.archive"]);

  const employee = await prisma.employee.findUnique({
    where: { id },
    include: { department: true, position: true },
  });
  if (!employee) notFound();
  if (employee.status === "ARCHIVED") redirect(`/management/employees/${employee.id}`);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";

  return (
    <div className="mx-auto max-w-[820px] space-y-5">
      <PageHeader
        eyebrow={employeeNumber(employee.seq)}
        title={t.management.employees.archiveTitle}
        description={t.management.employees.archiveBody}
        backHref={`/management/employees/${employee.id}`}
        backLabel={t.management.employees.viewProfile}
      />

      <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3.5">
        <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden />
        <p className="text-[12.5px] leading-5 text-[#7a540f]">{t.management.employees.archiveBody}</p>
      </div>

      <section className="card">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-canvas text-navy">
              <Archive className="h-[18px] w-[18px]" aria-hidden />
            </span>
            <div>
              <h2 className="text-[14px] font-semibold text-navy">{employee.fullName}</h2>
              <p className="text-[11.5px] text-muted">
                {employeeNumber(employee.seq)} · {locale === "sw" ? employee.department.nameSw : employee.department.name}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral">{t.management.categories[employee.category]}</Badge>
            <StatusBadge status="active" label={t.management.statuses.ACTIVE} />
          </div>
        </div>
        <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
              {t.management.fields.position}
            </dt>
            <dd className="mt-0.5 text-[13px] font-medium text-ink">
              {employee.position
                ? locale === "sw" && employee.position.titleSw
                  ? employee.position.titleSw
                  : employee.position.title
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
              {t.management.fields.hiredAt}
            </dt>
            <dd className="mt-0.5 text-[13px] font-medium text-ink">{formatDay(employee.hiredAt, localeKey)}</dd>
          </div>
        </dl>
        <div className="border-t border-line p-5 sm:p-6">
          <ArchiveEmployeeForm
            t={t}
            employeeId={employee.id}
            backHref={`/management/employees/${employee.id}`}
          />
        </div>
      </section>

      <p className="text-center text-[12px] text-muted">
        <Link href={`/management/employees/${employee.id}`} className={buttonClasses({ variant: "ghost", size: "sm" })}>
          {t.management.employees.back}
        </Link>
      </p>
    </div>
  );
}
