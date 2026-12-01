"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Archive, TriangleAlert } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ArchiveEmployeeForm } from "@/components/hr/archive-form";
import { buttonClasses } from "@/components/ui/button";
import { employeeNumber, formatDay } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";

type Summary = {
  id: string;
  seq: number | null;
  fullName: string;
  departmentName: string;
  departmentNameSw: string;
  positionTitle: string | null;
  positionTitleSw: string | null;
  hiredAt: string | null;
  category: string;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function EmployeeArchiveView({
  t,
  locale,
  employee: initialEmployee,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  employee: Summary;
}) {
  const [employee, setEmployee] = useState(initialEmployee);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const [row, departments, positions] = await Promise.all([
          bridge.getRecord({ resource: "Employee", id: initialEmployee.id }),
          bridge.listRecords({ resource: "Department", limit: 500 }),
          bridge.listRecords({ resource: "Position", limit: 500 }),
        ]);
        if (!row || cancelled) return;
        const department = departments.find((entry) => entry.id === row.departmentId);
        const position = positions.find((entry) => entry.id === row.positionId);
        setEmployee({
          id: asString(row.id),
          seq: typeof row.seq === "number" ? row.seq : null,
          fullName: asString(row.fullName),
          departmentName: asString(department?.name) || "—",
          departmentNameSw: asString(department?.nameSw) || asString(department?.name) || "—",
          positionTitle: typeof position?.title === "string" ? position.title : null,
          positionTitleSw: typeof position?.titleSw === "string" ? position.titleSw : null,
          hiredAt: typeof row.hiredAt === "string" ? row.hiredAt : null,
          category: asString(row.category) || "PERMANENT",
        });
      } catch {
        // Keep the server-rendered summary when the local read is unavailable.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialEmployee.id]);

  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const departmentName = locale === "sw" ? employee.departmentNameSw : employee.departmentName;
  const positionName =
    locale === "sw" && employee.positionTitleSw ? employee.positionTitleSw : employee.positionTitle;

  return (
    <div className="mx-auto max-w-[820px] space-y-5">
      <PageHeader
        eyebrow={employee.seq !== null ? employeeNumber(employee.seq) : "—"}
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
                {employee.seq !== null ? employeeNumber(employee.seq) : "—"} · {departmentName}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral">
              {t.management.categories[employee.category as keyof typeof t.management.categories] ??
                employee.category}
            </Badge>
            <StatusBadge status="active" label={t.management.statuses.ACTIVE} />
          </div>
        </div>
        <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
              {t.management.fields.position}
            </dt>
            <dd className="mt-0.5 text-[13px] font-medium text-ink">{positionName ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">
              {t.management.fields.hiredAt}
            </dt>
            <dd className="mt-0.5 text-[13px] font-medium text-ink">
              {employee.hiredAt ? formatDay(employee.hiredAt, localeKey) : "—"}
            </dd>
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
        <Link
          href={`/management/employees/${employee.id}`}
          className={buttonClasses({ variant: "ghost", size: "sm" })}
        >
          {t.management.employees.back}
        </Link>
      </p>
    </div>
  );
}
