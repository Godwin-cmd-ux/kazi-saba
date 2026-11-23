"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createElutionJobAction } from "@/app/(app)/engineering/actions";
import { initialEngState, type EngActionState } from "@/lib/engineering/form-state";
import { toDateInput, todayUtc } from "@/lib/hr/format";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

export function ElutionForm({
  t,
  machines,
  defaultMachineId,
  cancelHref,
}: {
  t: Dictionary;
  machines: { id: string; label: string }[];
  defaultMachineId?: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<EngActionState, FormData>(
    createElutionJobAction,
    initialEngState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={t.engineering.elution.jobDate} htmlFor="jobDate" required error={errors.jobDate?.[0]}>
            <Input
              id="jobDate"
              name="jobDate"
              type="date"
              defaultValue={toDateInput(todayUtc())}
              invalid={Boolean(errors.jobDate)}
              required
            />
          </Field>
          <Field label={t.engineering.elution.customer} htmlFor="customerName" required error={errors.customerName?.[0]}>
            <Input id="customerName" name="customerName" invalid={Boolean(errors.customerName)} required />
          </Field>
          <Field label={t.engineering.elution.contact} htmlFor="customerContact" error={errors.customerContact?.[0]}>
            <Input id="customerContact" name="customerContact" invalid={Boolean(errors.customerContact)} />
          </Field>
          <Field label={t.engineering.elution.machine} htmlFor="machineId" required error={errors.machineId?.[0]}>
            <Select
              id="machineId"
              name="machineId"
              defaultValue={defaultMachineId ?? ""}
              invalid={Boolean(errors.machineId)}
              required
            >
              <option value="">{t.management.fields.selectOption}</option>
              {machines.map((machine) => (
                <option key={machine.id} value={machine.id}>
                  {machine.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t.engineering.elution.estimated}
            htmlFor="estimatedProduct"
            required
            hint={t.engineering.elution.estimatedHint}
            error={errors.estimatedProduct?.[0]}
          >
            <Input
              id="estimatedProduct"
              name="estimatedProduct"
              type="number"
              step="0.001"
              min="0"
              inputMode="decimal"
              invalid={Boolean(errors.estimatedProduct)}
              required
            />
          </Field>
          <Field label={t.engineering.elution.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={3} invalid={Boolean(errors.notes)} />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-56">
          <SubmitButton pendingLabel={t.common.loading}>{t.engineering.recordElution}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
