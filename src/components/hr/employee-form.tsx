"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createEmployeeAction, updateEmployeeAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useOfflineSaveNotice } from "./use-offline-save";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

export type EmployeeFormValues = {
  id?: string;
  fullName: string;
  phone: string;
  email: string;
  dateOfBirth: string;
  nidaNumber: string;
  fromField: string;
  relativeName: string;
  relativePhone: string;
  sponsor1Name: string;
  sponsor1Phone: string;
  sponsor2Name: string;
  sponsor2Phone: string;
  departmentId: string;
  positionId: string;
  supervisorId: string;
  category: string;
  salaryGrade: string;
  basicSalaryTzs: string;
  bankName: string;
  bankAccount: string;
  hiredAt: string;
  notes: string;
};

export function EmployeeForm({
  t,
  mode,
  canSeeSensitive,
  departments,
  positions,
  supervisors,
  defaultValues,
  cancelHref,
}: {
  t: Dictionary;
  mode: "create" | "edit";
  canSeeSensitive: boolean;
  departments: { id: string; label: string }[];
  positions: { id: string; label: string }[];
  supervisors: { id: string; label: string }[];
  defaultValues: EmployeeFormValues;
  cancelHref: string;
}) {
  const router = useRouter();
  const confirmOfflineSave = useOfflineSaveNotice(t.management.savedOffline);
  const [state, setState] = useState<HrActionState>(initialHrState);
  const [pending, setPending] = useState(false);
  const errors = state.fieldErrors ?? {};
  const values = defaultValues;
  const fields = t.management.fields;

  function formInput(form: FormData): Record<string, unknown> {
    function value(key: string): string {
      const entry = form.get(key);
      return typeof entry === "string" ? entry.trim() : "";
    }
    const optional = (key: string) => (value(key) ? value(key) : null);
    const salary = value("basicSalaryTzs");
    return {
      id: value("employeeId") || undefined,
      fullName: value("fullName"),
      phone: value("phone"),
      email: optional("email"),
      dateOfBirth: optional("dateOfBirth"),
      nidaNumber: optional("nidaNumber"),
      fromField: optional("fromField"),
      relativeName: optional("relativeName"),
      relativePhone: optional("relativePhone"),
      sponsor1Name: optional("sponsor1Name"),
      sponsor1Phone: optional("sponsor1Phone"),
      sponsor2Name: optional("sponsor2Name"),
      sponsor2Phone: optional("sponsor2Phone"),
      departmentId: value("departmentId"),
      positionId: optional("positionId"),
      supervisorId: optional("supervisorId"),
      category: value("category"),
      salaryGrade: optional("salaryGrade"),
      basicSalaryTzs: salary ? Number(salary) : null,
      bankName: optional("bankName"),
      bankAccount: optional("bankAccount"),
      hiredAt: value("hiredAt"),
      notes: optional("notes"),
    };
  }

  function errorMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    const marker = message.lastIndexOf("Error: ");
    return marker >= 0 ? message.slice(marker + 7) : message;
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const bridge = desktopBridge();
    if (bridge) {
      setPending(true);
      try {
        await bridge.saveEmployee(formInput(formData));
        if (await confirmOfflineSave()) return;
        // The list is always cached by the desktop shell, so this works even
        // when the profile page itself has not been opened on this computer.
        router.push("/management/employees");
      } catch (error) {
        setState({ status: "error", message: errorMessage(error) });
      } finally {
        setPending(false);
      }
      return;
    }
    setPending(true);
    try {
      const action = mode === "create" ? createEmployeeAction : updateEmployeeAction;
      const result = await action(initialHrState, formData);
      if (result.status === "error") setState(result);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      {values.id ? <input type="hidden" name="employeeId" value={values.id} /> : null}

      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.employees.personalSection}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={fields.fullName} htmlFor="fullName" required error={errors.fullName?.[0]} className="sm:col-span-2">
            <Input id="fullName" name="fullName" defaultValue={values.fullName} invalid={Boolean(errors.fullName)} required />
          </Field>
          <Field label={fields.phone} htmlFor="phone" required error={errors.phone?.[0]}>
            <Input id="phone" name="phone" type="tel" defaultValue={values.phone} invalid={Boolean(errors.phone)} required />
          </Field>
          <Field label={fields.email} htmlFor="email" error={errors.email?.[0]}>
            <Input id="email" name="email" type="email" defaultValue={values.email} invalid={Boolean(errors.email)} />
          </Field>
          <Field label={fields.dob} htmlFor="dateOfBirth" error={errors.dateOfBirth?.[0]}>
            <Input
              id="dateOfBirth"
              name="dateOfBirth"
              type="date"
              defaultValue={values.dateOfBirth}
              invalid={Boolean(errors.dateOfBirth)}
            />
          </Field>
          <Field label={fields.from} htmlFor="fromField" hint={fields.fromHelp} error={errors.fromField?.[0]}>
            <Input id="fromField" name="fromField" defaultValue={values.fromField} invalid={Boolean(errors.fromField)} />
          </Field>
          <Field label={fields.relativeName} htmlFor="relativeName" error={errors.relativeName?.[0]}>
            <Input id="relativeName" name="relativeName" defaultValue={values.relativeName} invalid={Boolean(errors.relativeName)} />
          </Field>
          <Field label={fields.relativePhone} htmlFor="relativePhone" error={errors.relativePhone?.[0]}>
            <Input id="relativePhone" name="relativePhone" type="tel" defaultValue={values.relativePhone} invalid={Boolean(errors.relativePhone)} />
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.employees.sponsorSection}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted sm:col-span-2">
            {t.management.fields.sponsor1}
          </h3>
          <Field label={fields.sponsorName} htmlFor="sponsor1Name" error={errors.sponsor1Name?.[0]}>
            <Input id="sponsor1Name" name="sponsor1Name" maxLength={120} defaultValue={values.sponsor1Name} invalid={Boolean(errors.sponsor1Name)} />
          </Field>
          <Field label={fields.sponsorPhone} htmlFor="sponsor1Phone" error={errors.sponsor1Phone?.[0]}>
            <Input id="sponsor1Phone" name="sponsor1Phone" type="tel" defaultValue={values.sponsor1Phone} invalid={Boolean(errors.sponsor1Phone)} />
          </Field>
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-muted sm:col-span-2">
            {t.management.fields.sponsor2}
          </h3>
          <Field label={fields.sponsorName} htmlFor="sponsor2Name" error={errors.sponsor2Name?.[0]}>
            <Input id="sponsor2Name" name="sponsor2Name" maxLength={120} defaultValue={values.sponsor2Name} invalid={Boolean(errors.sponsor2Name)} />
          </Field>
          <Field label={fields.sponsorPhone} htmlFor="sponsor2Phone" error={errors.sponsor2Phone?.[0]}>
            <Input id="sponsor2Phone" name="sponsor2Phone" type="tel" defaultValue={values.sponsor2Phone} invalid={Boolean(errors.sponsor2Phone)} />
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.employees.employmentSection}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={fields.department} htmlFor="departmentId" required error={errors.departmentId?.[0]}>
            <Select id="departmentId" name="departmentId" defaultValue={values.departmentId} invalid={Boolean(errors.departmentId)} required>
              <option value="">{fields.selectOption}</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={fields.position} htmlFor="positionId" error={errors.positionId?.[0]}>
            <Select id="positionId" name="positionId" defaultValue={values.positionId} invalid={Boolean(errors.positionId)}>
              <option value="">{fields.none}</option>
              {positions.map((position) => (
                <option key={position.id} value={position.id}>
                  {position.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={fields.supervisor} htmlFor="supervisorId" error={errors.supervisorId?.[0]}>
            <Select id="supervisorId" name="supervisorId" defaultValue={values.supervisorId} invalid={Boolean(errors.supervisorId)}>
              <option value="">{fields.none}</option>
              {supervisors.map((supervisor) => (
                <option key={supervisor.id} value={supervisor.id}>
                  {supervisor.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={fields.category} htmlFor="category" required error={errors.category?.[0]}>
            <Select id="category" name="category" defaultValue={values.category || "PERMANENT"} required>
              {(["PERMANENT", "FIXED_TERM", "PROBATION"] as const).map((category) => (
                <option key={category} value={category}>
                  {t.management.categories[category]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={fields.hiredAt} htmlFor="hiredAt" required error={errors.hiredAt?.[0]}>
            <Input id="hiredAt" name="hiredAt" type="date" defaultValue={values.hiredAt} invalid={Boolean(errors.hiredAt)} required />
          </Field>
        </div>
      </section>

      {canSeeSensitive ? (
        <section className="card">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{t.management.employees.sensitiveSection}</h2>
            <p className="mt-0.5 text-[12px] leading-5 text-muted">{t.management.employees.sensitiveHint}</p>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
            <Field label={fields.nida} htmlFor="nidaNumber" error={errors.nidaNumber?.[0]}>
              <Input id="nidaNumber" name="nidaNumber" defaultValue={values.nidaNumber} invalid={Boolean(errors.nidaNumber)} />
            </Field>
            <Field label={fields.salaryGrade} htmlFor="salaryGrade" error={errors.salaryGrade?.[0]}>
              <Input id="salaryGrade" name="salaryGrade" defaultValue={values.salaryGrade} invalid={Boolean(errors.salaryGrade)} />
            </Field>
            <Field
              label={t.finance.payroll.basicSalary}
              htmlFor="basicSalaryTzs"
              hint={t.finance.common.amount}
              error={errors.basicSalaryTzs?.[0]}
            >
              <Input
                id="basicSalaryTzs"
                name="basicSalaryTzs"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                defaultValue={values.basicSalaryTzs}
                invalid={Boolean(errors.basicSalaryTzs)}
              />
            </Field>
            <Field label={fields.bankName} htmlFor="bankName" error={errors.bankName?.[0]}>
              <Input id="bankName" name="bankName" defaultValue={values.bankName} invalid={Boolean(errors.bankName)} />
            </Field>
            <Field label={fields.bankAccount} htmlFor="bankAccount" error={errors.bankAccount?.[0]}>
              <Input id="bankAccount" name="bankAccount" defaultValue={values.bankAccount} invalid={Boolean(errors.bankAccount)} />
            </Field>
          </div>
        </section>
      ) : null}

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.employees.notesSection}</h2>
        </div>
        <div className="p-5 sm:p-6">
          <Field label={fields.notes} htmlFor="notes" error={errors.notes?.[0]}>
            <Textarea id="notes" name="notes" rows={4} defaultValue={values.notes} invalid={Boolean(errors.notes)} />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-56">
          <SubmitButton pendingLabel={t.common.loading}>
            {mode === "create" ? t.management.employees.new : t.common.save}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
