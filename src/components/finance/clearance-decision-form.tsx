"use client";

import { useActionState, useId } from "react";
import { decideClearanceAction } from "@/app/(app)/finance/clearance/actions";
import type { Dictionary } from "@/i18n";
import type { FinanceActionState } from "@/lib/finance/form-state";
import { initialFinanceState } from "@/lib/finance/form-state";
import { Field, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/auth/submit-button";
import { ActionErrorToast } from "@/components/ui/flash-toast";

export function ClearanceDecisionForm({ t, clearanceId, returnTo }: { t: Dictionary; clearanceId: string; returnTo?: string }) {
  const [state, formAction] = useActionState<FinanceActionState, FormData>(
    decideClearanceAction,
    initialFinanceState,
  );
  const x = t.finance.clearance;
  const noteId = useId();

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="clearanceId" value={clearanceId} />
      <input type="hidden" name="returnTo" value={returnTo ?? ""} />
      <ActionErrorToast message={state.message} />
      <Field label={x.decisionNote} htmlFor={noteId} error={state.fieldErrors?.note?.[0]}>
        <Textarea id={noteId} name="note" rows={3} maxLength={500} />
      </Field>
      <div className="flex flex-col gap-2 sm:flex-row">
        <SubmitButton name="decision" value="CLEARED" pendingLabel={t.common.loading} variant="success">
          {x.clear}
        </SubmitButton>
        <SubmitButton name="decision" value="REJECTED" pendingLabel={t.common.loading} variant="danger">
          {x.reject}
        </SubmitButton>
      </div>
    </form>
  );
}
