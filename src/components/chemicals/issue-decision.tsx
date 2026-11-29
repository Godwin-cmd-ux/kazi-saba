"use client";

import { useActionState, useId } from "react";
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

export function IssueDecision({ t, issueId, returnTo }: { t: Dictionary; issueId: string; returnTo?: string }) {
  const [approveState, approveAction] = useActionState<ChemActionState, FormData>(
    approveIssueAction,
    initialChemState,
  );
  const [rejectState, rejectAction] = useActionState<ChemActionState, FormData>(
    rejectIssueAction,
    initialChemState,
  );
  const noteId = useId();

  return (
    <div className="space-y-4">
      <form action={approveAction} className="space-y-3">
        <input type="hidden" name="issueId" value={issueId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={approveState} />
        <SubmitButton pendingLabel={t.common.loading} variant="success">
          {t.chemicals.issues.approve}
        </SubmitButton>
      </form>

      <form action={rejectAction} className="space-y-3 border-t border-line pt-4">
        <input type="hidden" name="issueId" value={issueId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={rejectState} />
        <Field label={t.chemicals.issues.rejectNote} htmlFor={noteId}>
          <Textarea id={noteId} name="decisionNote" rows={2} />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {t.chemicals.issues.reject}
        </SubmitButton>
      </form>
    </div>
  );
}
