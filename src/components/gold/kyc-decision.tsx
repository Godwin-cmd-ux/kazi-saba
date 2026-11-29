"use client";

import { useActionState, useId } from "react";
import { rejectKycAction, verifyKycAction } from "@/app/(app)/gold/actions";
import { initialGoldState, type GoldActionState } from "@/lib/gold/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

function ErrorAlert({ state }: { state: GoldActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export function KycDecision({ t, kycId, returnTo }: { t: Dictionary; kycId: string; returnTo?: string }) {
  const k = t.gold.kyc;
  const [verifyState, verifyAction] = useActionState<GoldActionState, FormData>(
    verifyKycAction,
    initialGoldState,
  );
  const [rejectState, rejectAction] = useActionState<GoldActionState, FormData>(
    rejectKycAction,
    initialGoldState,
  );
  const verifyNoteId = useId();
  const rejectNoteId = useId();

  return (
    <div className="space-y-4">
      <form action={verifyAction} className="space-y-3">
        <input type="hidden" name="kycId" value={kycId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={verifyState} />
        <Field label={k.reviewNote} htmlFor={verifyNoteId}>
          <Textarea id={verifyNoteId} name="reviewNote" rows={2} maxLength={600} />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="success">
          {k.verify}
        </SubmitButton>
      </form>

      <form action={rejectAction} className="space-y-3 border-t border-line pt-4">
        <input type="hidden" name="kycId" value={kycId} />
        <input type="hidden" name="returnTo" value={returnTo ?? ""} />
        <ErrorAlert state={rejectState} />
        <Field label={k.reviewNote} htmlFor={rejectNoteId} required error={rejectState.fieldErrors?.reviewNote?.[0]}>
          <Textarea id={rejectNoteId} name="reviewNote" rows={2} maxLength={600} minLength={3} required />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {k.reject}
        </SubmitButton>
      </form>
    </div>
  );
}
