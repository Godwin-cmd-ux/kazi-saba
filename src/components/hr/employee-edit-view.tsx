"use client";

import { useEffect, useState } from "react";
import type { Dictionary } from "@/i18n";
import { PageHeader } from "@/components/ui/page-header";
import { EmployeeForm, type EmployeeFormValues } from "@/components/hr/employee-form";
import { toDateInput } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";

type Option = { id: string; label: string };

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function valuesFromRow(
  row: Record<string, unknown>,
  canSeeSensitive: boolean,
  previous: EmployeeFormValues,
): EmployeeFormValues {
  return {
    ...previous,
    id: asString(row.id),
    fullName: asString(row.fullName),
    phone: asString(row.phone),
    email: asString(row.email),
    dateOfBirth: toDateInput(row.dateOfBirth ? new Date(String(row.dateOfBirth)) : null),
    nidaNumber: canSeeSensitive ? asString(row.nidaNumber) : "",
    fromField: asString(row.fromField),
    relativeName: asString(row.relativeName),
    relativePhone: asString(row.relativePhone),
    sponsor1Name: asString(row.sponsor1Name),
    sponsor1Phone: asString(row.sponsor1Phone),
    sponsor2Name: asString(row.sponsor2Name),
    sponsor2Phone: asString(row.sponsor2Phone),
    departmentId: asString(row.departmentId),
    positionId: asString(row.positionId),
    supervisorId: asString(row.supervisorId),
    category: asString(row.category) || "PERMANENT",
    salaryGrade: canSeeSensitive ? asString(row.salaryGrade) : "",
    basicSalaryTzs:
      canSeeSensitive && row.basicSalaryTzs !== null && row.basicSalaryTzs !== undefined
        ? String(row.basicSalaryTzs)
        : "",
    bankName: canSeeSensitive ? asString(row.bankName) : "",
    bankAccount: canSeeSensitive ? asString(row.bankAccount) : "",
    hiredAt: toDateInput(row.hiredAt ? new Date(String(row.hiredAt)) : null),
    notes: asString(row.notes),
  };
}

export function EmployeeEditView({
  t,
  locale,
  employeeId,
  initialValues,
  initialDepartments,
  initialPositions,
  initialSupervisors,
  canSeeSensitive,
  embedded = false,
}: {
  t: Dictionary;
  locale: "en" | "sw";
  employeeId: string;
  initialValues: EmployeeFormValues;
  initialDepartments: Option[];
  initialPositions: Option[];
  initialSupervisors: Option[];
  canSeeSensitive: boolean;
  /** Rendered inside a dialog, where the page header would repeat the title. */
  embedded?: boolean;
}) {
  const [values, setValues] = useState(initialValues);
  const [departments, setDepartments] = useState(initialDepartments);
  const [positions, setPositions] = useState(initialPositions);
  const [supervisors, setSupervisors] = useState(initialSupervisors);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const [employee, departmentRows, positionRows, employeeRows] = await Promise.all([
          bridge.getRecord({ resource: "Employee", id: employeeId }),
          bridge.listRecords({ resource: "Department", limit: 500 }),
          bridge.listRecords({ resource: "Position", limit: 500 }),
          bridge.listRecords({ resource: "Employee", limit: 5000 }),
        ]);
        if (cancelled) return;
        if (employee) setValues((current) => valuesFromRow(employee, canSeeSensitive, current));
        setDepartments(
          departmentRows.map((row) => ({
            id: asString(row.id),
            label:
              locale === "sw"
                ? asString(row.nameSw) || asString(row.name)
                : asString(row.name),
          })),
        );
        setPositions(
          positionRows.map((row) => ({
            id: asString(row.id),
            label:
              locale === "sw" && typeof row.titleSw === "string" && row.titleSw
                ? row.titleSw
                : asString(row.title),
          })),
        );
        setSupervisors(
          employeeRows
            .filter((row) => row.status === "ACTIVE" && row.id !== employeeId)
            .map((row) => ({ id: asString(row.id), label: asString(row.fullName) }))
            .sort((a, b) => a.label.localeCompare(b.label)),
        );
      } catch {
        // Keep the server-provided values if the local profile is unavailable.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canSeeSensitive, employeeId, locale]);

  return (
    <div className={embedded ? "space-y-5" : "mx-auto max-w-[1000px] space-y-5"}>
      {embedded ? null : (
        <PageHeader
          eyebrow={values.fullName}
          title={t.management.employees.editTitle}
          description={t.management.employees.editBody}
          backHref={`/management/employees/${employeeId}`}
          backLabel={t.management.employees.viewProfile}
        />
      )}
      <EmployeeForm
        key={`${values.id ?? ""}:${values.fullName}`}
        t={t}
        mode="edit"
        canSeeSensitive={canSeeSensitive}
        departments={departments}
        positions={positions}
        supervisors={supervisors}
        defaultValues={values}
        cancelHref={`/management/employees/${employeeId}`}
      />
    </div>
  );
}
