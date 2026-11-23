"use client";

import { useActionState } from "react";
import { approveIssueAction, rejectIssueAction } from "@/app/(app)/chemicals/actions";
import { initialChemState, type ChemActionState } from "@/lib/chemicals/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

function ErrorAlert({ state }: { state: ChemActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export function IssueDecision({ t, issueId }: { t: Dictionary; issueId: string }) {
  const [approveState, approveAction] = useActionState<ChemActionState, FormData>(
    approveIssueAction,
    initialChemState,
  );
  const [rejectState, rejectAction] = useActionState<ChemActionState, FormData>(
    rejectIssueAction,
    initialChemState,
  );

  return (
    <div className="space-y-4">
      <form action={approveAction} className="space-y-3">
        <input type="hidden" name="issueId" value={issueId} />
        <ErrorAlert state={approveState} />
        <SubmitButton pendingLabel={t.common.loading} variant="success">
          {t.chemicals.issues.approve}
        </SubmitButton>
      </form>

      <form action={rejectAction} className="space-y-3 border-t border-line pt-4">
        <input type="hidden" name="issueId" value={issueId} />
        <ErrorAlert state={rejectState} />
        <Field label={t.chemicals.issues.rejectNote} htmlFor="decisionNote">
          <Textarea id="decisionNote" name="decisionNote" rows={2} />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {t.chemicals.issues.reject}
        </SubmitButton>
      </form>
    </div>
  );
}
