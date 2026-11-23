"use client";

import { useActionState } from "react";
import { awardQuotationAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

export function AwardForm({
  t,
  rfqId,
  quotationId,
}: {
  t: Dictionary;
  rfqId: string;
  quotationId: string;
}) {
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    awardQuotationAction,
    initialProcState,
  );

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="rfqId" value={rfqId} />
      <input type="hidden" name="quotationId" value={quotationId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Field label={t.procurement.purchaseOrders.expectedDate} htmlFor={`expected-${quotationId}`}>
        <Input id={`expected-${quotationId}`} name="expectedDate" type="date" />
      </Field>
      <Field label={t.procurement.purchaseOrders.notes} htmlFor={`awardNotes-${quotationId}`}>
        <Textarea id={`awardNotes-${quotationId}`} name="notes" rows={2} />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {t.procurement.rfqs.award}
      </SubmitButton>
    </form>
  );
}
