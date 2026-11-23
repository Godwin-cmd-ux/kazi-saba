"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createCasualWorkerAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

export function CasualWorkerForm({
  t,
  departments,
  defaultDepartmentId,
  cancelHref,
}: {
  t: Dictionary;
  departments: { id: string; label: string }[];
  defaultDepartmentId: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<HrActionState, FormData>(
    createCasualWorkerAction,
    initialHrState,
  );
  const errors = state.fieldErrors ?? {};
  const fields = t.management.fields;

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.employees.personalSection}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={fields.fullName} htmlFor="fullName" required error={errors.fullName?.[0]} className="sm:col-span-2">
            <Input id="fullName" name="fullName" invalid={Boolean(errors.fullName)} required />
          </Field>
          <Field label={fields.phone} htmlFor="phone" required error={errors.phone?.[0]}>
            <Input id="phone" name="phone" type="tel" invalid={Boolean(errors.phone)} required />
          </Field>
          <Field label={fields.from} htmlFor="fromField" hint={fields.fromHelp} error={errors.fromField?.[0]}>
            <Input id="fromField" name="fromField" invalid={Boolean(errors.fromField)} />
          </Field>
          <Field
            label={fields.relativeName}
            htmlFor="relativeContacts"
            error={errors.relativeContacts?.[0]}
            className="sm:col-span-2"
          >
            <Input id="relativeContacts" name="relativeContacts" invalid={Boolean(errors.relativeContacts)} />
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.employees.employmentSection}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={fields.department} htmlFor="departmentId" required error={errors.departmentId?.[0]}>
            <Select
              id="departmentId"
              name="departmentId"
              defaultValue={defaultDepartmentId}
              invalid={Boolean(errors.departmentId)}
              required
            >
              <option value="">{fields.selectOption}</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.management.casual.dailyRate} htmlFor="dailyRate" required error={errors.dailyRate?.[0]}>
            <Input
              id="dailyRate"
              name="dailyRate"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              invalid={Boolean(errors.dailyRate)}
              required
            />
          </Field>
          <Field label={fields.startDate} htmlFor="startDate" required error={errors.startDate?.[0]}>
            <Input id="startDate" name="startDate" type="date" invalid={Boolean(errors.startDate)} required />
          </Field>
          <Field label={fields.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={3} invalid={Boolean(errors.notes)} />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-64">
          <SubmitButton pendingLabel={t.common.loading}>{t.management.casual.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
