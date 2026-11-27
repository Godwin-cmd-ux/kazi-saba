"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { savePerformanceReportAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";

function PerformanceButtons({
  t,
  cancelHref,
  resubmit,
}: {
  t: Dictionary;
  cancelHref: string;
  resubmit: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
        {t.common.cancel}
      </Link>
      {!resubmit ? (
        <button
          type="submit"
          name="intent"
          value="draft"
          disabled={pending}
          className={buttonClasses({ variant: "secondary" })}
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {t.management.performance.saveDraft}
        </button>
      ) : null}
      <button
        type="submit"
        name="intent"
        value="submit"
        disabled={pending}
        className={buttonClasses({ variant: "primary" })}
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
        {resubmit ? t.management.performance.resubmit : t.management.performance.submit}
      </button>
    </div>
  );
}

export function PerformanceForm({
  t,
  mode,
  departments,
  employees,
  reportId,
  cancelHref,
  isReturned = false,
  defaultValues,
}: {
  t: Dictionary;
  mode: "create" | "edit";
  departments: { id: string; label: string }[];
  employees?: { id: string; label: string }[];
  reportId?: string;
  cancelHref: string;
  isReturned?: boolean;
  defaultValues: {
    employeeId?: string;
    departmentId: string;
    reportDate: string;
    workCompleted: string;
    activities: string;
    achievements: string;
    challenges: string;
  };
}) {
  const [state, formAction] = useActionState<HrActionState, FormData>(
    savePerformanceReportAction,
    initialHrState,
  );
  const errors = state.fieldErrors ?? {};
  const resubmit = mode === "edit" && isReturned;

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {reportId ? <input type="hidden" name="reportId" value={reportId} /> : null}
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.performance.title}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          {employees ? (
            <Field
              label={t.management.leave.employee}
              htmlFor="employeeId"
              required
              error={errors.employeeId?.[0]}
            >
              <Select
                id="employeeId"
                name="employeeId"
                defaultValue={defaultValues.employeeId}
                invalid={Boolean(errors.employeeId)}
                required
              >
                <option value="">{t.management.fields.selectOption}</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.label}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field
            label={t.management.performance.department}
            htmlFor="departmentId"
            required
            error={errors.departmentId?.[0]}
          >
            <input type="hidden" name="departmentId" value={defaultValues.departmentId} />
            <Input
              id="departmentId"
              value={departments.find((department) => department.id === defaultValues.departmentId)?.label ?? ""}
              readOnly
              aria-readonly="true"
            />
          </Field>
          <Field
            label={t.management.performance.reportDate}
            htmlFor="reportDate"
            required
            error={errors.reportDate?.[0]}
          >
            <Input
              id="reportDate"
              name="reportDate"
              type="date"
              defaultValue={defaultValues.reportDate}
              invalid={Boolean(errors.reportDate)}
              required
            />
          </Field>
          <Field
            label={t.management.performance.workCompleted}
            htmlFor="workCompleted"
            required
            error={errors.workCompleted?.[0]}
            className="sm:col-span-2"
          >
            <Textarea
              id="workCompleted"
              name="workCompleted"
              rows={4}
              defaultValue={defaultValues.workCompleted}
              invalid={Boolean(errors.workCompleted)}
              required
            />
          </Field>
          <Field label={t.management.performance.activities} htmlFor="activities" error={errors.activities?.[0]}>
            <Textarea id="activities" name="activities" rows={3} defaultValue={defaultValues.activities} />
          </Field>
          <Field label={t.management.performance.achievements} htmlFor="achievements" error={errors.achievements?.[0]}>
            <Textarea id="achievements" name="achievements" rows={3} defaultValue={defaultValues.achievements} />
          </Field>
          <Field
            label={t.management.performance.challenges}
            htmlFor="challenges"
            error={errors.challenges?.[0]}
            className="sm:col-span-2"
          >
            <Textarea id="challenges" name="challenges" rows={3} defaultValue={defaultValues.challenges} />
          </Field>
        </div>
      </section>

      {mode === "create" || resubmit ? (
        <section className="card">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{t.management.performance.attachment}</h2>
          </div>
          <div className="p-5 sm:p-6">
            <Field
              label={t.management.performance.attachment}
              htmlFor="document"
              hint={t.management.documents.fileHint}
            >
              <input
                id="document"
                name="document"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                className="block w-full rounded-lg border border-line bg-white px-3 py-2 text-[12.5px] text-muted file:mr-3 file:rounded-md file:border-0 file:bg-navy file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-white hover:file:bg-navy-800"
              />
            </Field>
          </div>
        </section>
      ) : null}

      <PerformanceButtons t={t} cancelHref={cancelHref} resubmit={resubmit} />
    </form>
  );
}
