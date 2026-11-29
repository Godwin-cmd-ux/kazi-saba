"use client";

import { useActionState, useId } from "react";
import { approveAdjustmentAction, rejectAdjustmentAction } from "@/app/(app)/chemicals/actions";
import { initialChemState, type ChemActionState } from "@/lib/chemicals/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

function ErrorAlert({ state }: { state: ChemActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export function AdjustmentDecision({ t, adjustmentId, returnTo }: { t: Dictionary; adjustmentId: string; returnTo?: string }) {
  const [approveState, approveAction] = useActionState<ChemActionState, FormData>(
    approveAdjustmentAction,
    initialChemState,
  );
  const [rejectState, rejectAction] = useActionState<ChemActionState, FormData>(
    rejectAdjustmentAction,
    initialChemState,
  );
  const noteId = useId();

  return (
    <div className="space-y-4">
      <form action={approveAction} className="space-y-3">
        <input type="hidden" name="adjustmentId" value={adjustmentId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={approveState} />
        <SubmitButton pendingLabel={t.common.loading} variant="success">
          {t.chemicals.adjustments.approve}
        </SubmitButton>
      </form>

      <form action={rejectAction} className="space-y-3 border-t border-line pt-4">
        <input type="hidden" name="adjustmentId" value={adjustmentId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={rejectState} />
        <Field label={t.chemicals.adjustments.rejectNote} htmlFor={noteId}>
          <Textarea id={noteId} name="decisionNote" rows={2} />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {t.chemicals.adjustments.reject}
        </SubmitButton>
      </form>
    </div>
  );
}
