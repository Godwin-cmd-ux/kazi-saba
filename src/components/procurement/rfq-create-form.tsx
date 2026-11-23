"use client";

import { useActionState } from "react";
import { createRfqAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

export function RfqCreateForm({ t, requisitionId }: { t: Dictionary; requisitionId: string }) {
  const r = t.procurement.requisitions;
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    createRfqAction,
    initialProcState,
  );

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="requisitionId" value={requisitionId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Field label={t.procurement.rfqs.deadline} htmlFor="deadline">
        <Input id="deadline" name="deadline" type="date" />
      </Field>
      <Field label={t.procurement.rfqs.notes} htmlFor="rfqNotes">
        <Textarea id="rfqNotes" name="notes" rows={2} />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {r.createRfq}
      </SubmitButton>
    </form>
  );
}
