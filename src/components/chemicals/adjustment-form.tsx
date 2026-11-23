"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { createAdjustmentAction } from "@/app/(app)/chemicals/actions";
import { initialChemState, type ChemActionState } from "@/lib/chemicals/form-state";
import { formatQty } from "@/lib/chemicals/format";
import { toDateInput, todayUtc } from "@/lib/hr/format";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

type BatchOption = {
  id: string;
  label: string;
  available: number;
  unitLabel: string;
};

export function AdjustmentForm({
  t,
  batches,
  defaultBatchId,
  cancelHref,
}: {
  t: Dictionary;
  batches: BatchOption[];
  defaultBatchId?: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<ChemActionState, FormData>(
    createAdjustmentAction,
    initialChemState,
  );
  const errors = state.fieldErrors ?? {};
  const [batchId, setBatchId] = useState(defaultBatchId ?? "");
  const selected = batches.find((batch) => batch.id === batchId);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={t.chemicals.adjustments.date} htmlFor="adjustmentDate" required error={errors.adjustmentDate?.[0]}>
            <Input
              id="adjustmentDate"
              name="adjustmentDate"
              type="date"
              defaultValue={toDateInput(todayUtc())}
              invalid={Boolean(errors.adjustmentDate)}
              required
            />
          </Field>
          <Field label={t.chemicals.adjustments.type} htmlFor="type" required error={errors.type?.[0]}>
            <Select id="type" name="type" defaultValue="POSITIVE" invalid={Boolean(errors.type)} required>
              <option value="POSITIVE">{t.chemicals.adjustments.types.POSITIVE}</option>
              <option value="NEGATIVE">{t.chemicals.adjustments.types.NEGATIVE}</option>
            </Select>
          </Field>
          <Field
            label={t.chemicals.adjustments.batch}
            htmlFor="batchId"
            required
            error={errors.batchId?.[0]}
            hint={
              selected
                ? `${t.chemicals.adjustments.available}: ${formatQty(selected.available)} ${selected.unitLabel}`
                : undefined
            }
          >
            <Select
              id="batchId"
              name="batchId"
              value={batchId}
              onChange={(event) => setBatchId(event.target.value)}
              invalid={Boolean(errors.batchId)}
              required
            >
              <option value="">{t.management.fields.selectOption}</option>
              {batches.map((batch) => (
                <option key={batch.id} value={batch.id}>
                  {batch.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.chemicals.adjustments.quantity} htmlFor="quantity" required error={errors.quantity?.[0]}>
            <Input
              id="quantity"
              name="quantity"
              type="number"
              step="0.001"
              min="0"
              inputMode="decimal"
              invalid={Boolean(errors.quantity)}
              required
            />
          </Field>
          <Field
            label={t.chemicals.adjustments.reason}
            htmlFor="reason"
            required
            error={errors.reason?.[0]}
            className="sm:col-span-2"
          >
            <Textarea id="reason" name="reason" rows={3} invalid={Boolean(errors.reason)} required />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{t.chemicals.adjustments.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
