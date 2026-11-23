"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createLeaveRequestAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

const LEAVE_TYPES = ["ANNUAL", "SICK", "MATERNITY", "PATERNITY", "COMPASSIONATE", "UNPAID"] as const;

export function LeaveRequestForm({
  t,
  employees,
  defaultEmployeeId,
  cancelHref,
}: {
  t: Dictionary;
  employees: { id: string; label: string }[];
  defaultEmployeeId?: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<HrActionState, FormData>(
    createLeaveRequestAction,
    initialHrState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field
            label={t.management.leave.employee}
            htmlFor="employeeId"
            required
            error={errors.employeeId?.[0]}
            className="sm:col-span-2"
          >
            <Select id="employeeId" name="employeeId" defaultValue={defaultEmployeeId} invalid={Boolean(errors.employeeId)} required>
              <option value="">{t.management.fields.selectOption}</option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.management.leave.type} htmlFor="type" required error={errors.type?.[0]}>
            <Select id="type" name="type" defaultValue="ANNUAL" required>
              {LEAVE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t.management.leaveTypes[type]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="hidden sm:block" />
          <Field label={t.management.leave.start} htmlFor="startDate" required error={errors.startDate?.[0]}>
            <Input id="startDate" name="startDate" type="date" invalid={Boolean(errors.startDate)} required />
          </Field>
          <Field
            label={t.management.leave.end}
            htmlFor="endDate"
            required
            hint={t.management.leave.daysHint}
            error={errors.endDate?.[0]}
          >
            <Input id="endDate" name="endDate" type="date" invalid={Boolean(errors.endDate)} required />
          </Field>
          <Field label={t.management.leave.reason} htmlFor="reason" error={errors.reason?.[0]} className="sm:col-span-2">
            <Textarea id="reason" name="reason" rows={3} invalid={Boolean(errors.reason)} />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-56">
          <SubmitButton pendingLabel={t.common.loading}>{t.management.leave.requestTitle}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
