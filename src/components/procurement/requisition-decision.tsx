"use client";

import { useActionState, useId } from "react";
import {
  approveRequisitionAction,
  rejectRequisitionAction,
} from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

function ErrorAlert({ state }: { state: ProcActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export function RequisitionDecision({ t, requisitionId, returnTo }: { t: Dictionary; requisitionId: string; returnTo?: string }) {
  const r = t.procurement.requisitions;
  const [approveState, approveAction] = useActionState<ProcActionState, FormData>(
    approveRequisitionAction,
    initialProcState,
  );
  const [rejectState, rejectAction] = useActionState<ProcActionState, FormData>(
    rejectRequisitionAction,
    initialProcState,
  );
  const noteId = useId();

  return (
    <div className="space-y-4">
      <form action={approveAction} className="space-y-3">
        <input type="hidden" name="requisitionId" value={requisitionId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={approveState} />
        <SubmitButton pendingLabel={t.common.loading} variant="success">
          {r.approve}
        </SubmitButton>
      </form>

      <form action={rejectAction} className="space-y-3 border-t border-line pt-4">
        <input type="hidden" name="requisitionId" value={requisitionId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={rejectState} />
        <Field label={r.rejectNote} htmlFor={noteId}>
          <Textarea id={noteId} name="decisionNote" rows={2} />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {r.reject}
        </SubmitButton>
      </form>
    </div>
  );
}
