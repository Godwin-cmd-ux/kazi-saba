"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createContractAction, renewContractAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

export function ContractForm({
  t,
  mode,
  employees = [],
  contractId,
  defaultStart,
  defaultEnd,
  defaultNotes,
  defaultEmployeeId,
  cancelHref,
}: {
  t: Dictionary;
  mode: "create" | "renew";
  employees?: { id: string; label: string }[];
  contractId?: string;
  defaultStart: string;
  defaultEnd: string;
  defaultNotes?: string;
  defaultEmployeeId?: string;
  cancelHref: string;
}) {
  const action = mode === "create" ? createContractAction : renewContractAction;
  const [state, formAction] = useActionState<HrActionState, FormData>(action, initialHrState);
  const errors = state.fieldErrors ?? {};
  const fields = t.management.fields;

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {contractId ? <input type="hidden" name="contractId" value={contractId} /> : null}
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.contracts.termsSection}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          {mode === "create" ? (
            <Field
              label={t.management.contracts.employee}
              htmlFor="employeeId"
              required
              error={errors.employeeId?.[0]}
              className="sm:col-span-2"
            >
              <Select id="employeeId" name="employeeId" defaultValue={defaultEmployeeId} invalid={Boolean(errors.employeeId)} required>
                <option value="">{fields.selectOption}</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.label}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label={fields.startDate} htmlFor="startDate" required error={errors.startDate?.[0]}>
            <Input
              id="startDate"
              name="startDate"
              type="date"
              defaultValue={defaultStart}
              invalid={Boolean(errors.startDate)}
              required
            />
          </Field>
          <Field label={fields.endDate} htmlFor="endDate" error={errors.endDate?.[0]}>
            <Input id="endDate" name="endDate" type="date" defaultValue={defaultEnd} invalid={Boolean(errors.endDate)} />
          </Field>
          <Field label={fields.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={3} defaultValue={defaultNotes ?? ""} invalid={Boolean(errors.notes)} />
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.contracts.documentSection}</h2>
        </div>
        <div className="p-5 sm:p-6">
          <Field label={t.management.contracts.uploadDocument} htmlFor="document" hint={t.management.documents.fileHint}>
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

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-56">
          <SubmitButton pendingLabel={t.common.loading}>
            {mode === "create" ? t.management.contracts.new : t.management.contracts.renew}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
