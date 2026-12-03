"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { savePerformanceReportAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { buttonClasses } from "@/components/ui/button";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useOfflineSaveNotice } from "./use-offline-save";

function messageOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const marker = message.lastIndexOf("Error: ");
  return marker >= 0 ? message.slice(marker + 7) : message;
}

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
  employees?: { id: string; label: string; departmentId: string }[];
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
  const router = useRouter();
  const confirmOfflineSave = useOfflineSaveNotice(t.management.savedOffline);
  // The report belongs to the department of the employee it is filed for, so
  // choosing an employee moves the (read-only) department with it.
  const [departmentId, setDepartmentId] = useState(defaultValues.departmentId);
  const [state, formAction] = useActionState<HrActionState, FormData>(
    savePerformanceReportAction,
    initialHrState,
  );
  const [localState, setLocalState] = useState<HrActionState>(initialHrState);
  const [saving, setSaving] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const errors = state.fieldErrors ?? localState.fieldErrors ?? {};
  const resubmit = mode === "edit" && isReturned;

  useEffect(() => {
    setIsDesktop(desktopBridge() !== null);
  }, []);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    const bridge = desktopBridge();
    if (!bridge) return;
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const value = (key: string) => {
      const entry = formData.get(key);
      return typeof entry === "string" ? entry.trim() : "";
    };
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const intent = submitter?.value === "submit" ? "submit" : "draft";
    setSaving(true);
    setLocalState(initialHrState);
    try {
      const saved = await bridge.savePerformanceReport({
        ...(mode === "edit" && reportId ? { reportId } : {}),
        employeeId: value("employeeId") || defaultValues.employeeId || "",
        departmentId: value("departmentId") || departmentId,
        reportDate: value("reportDate"),
        workCompleted: value("workCompleted"),
        activities: value("activities") || null,
        achievements: value("achievements") || null,
        challenges: value("challenges") || null,
        intent,
      });
      if (await confirmOfflineSave()) return;
      const base = window.location.pathname.startsWith("/workflows")
        ? "/workflows/performance"
        : "/management/performance";
      router.push(`${base}/${saved.id}?saved=${intent}`);
    } catch (error) {
      setLocalState({ status: "error", message: messageOf(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form action={formAction} onSubmit={onSubmit} className="space-y-5" noValidate>
      {reportId ? <input type="hidden" name="reportId" value={reportId} /> : null}
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {localState.status === "error" && localState.message ? (
        <ActionErrorToast message={localState.message} />
      ) : null}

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
                onChange={(event) => {
                  const next = employees?.find((employee) => employee.id === event.target.value);
                  if (next) setDepartmentId(next.departmentId);
                }}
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
            <input type="hidden" name="departmentId" value={departmentId} />
            <Input
              id="departmentId"
              value={departments.find((department) => department.id === departmentId)?.label ?? ""}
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

      {(mode === "create" || resubmit) && !isDesktop ? (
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
      {saving ? (
        <p role="status" className="text-right text-[12px] font-medium text-muted">
          {t.common.loading}
        </p>
      ) : null}
    </form>
  );
}
