"use client";

import { useActionState } from "react";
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

export function KycDecision({ t, kycId }: { t: Dictionary; kycId: string }) {
  const k = t.gold.kyc;
  const [verifyState, verifyAction] = useActionState<GoldActionState, FormData>(
    verifyKycAction,
    initialGoldState,
  );
  const [rejectState, rejectAction] = useActionState<GoldActionState, FormData>(
    rejectKycAction,
    initialGoldState,
  );

  return (
    <div className="space-y-4">
      <form action={verifyAction} className="space-y-3">
        <input type="hidden" name="kycId" value={kycId} />
        <ErrorAlert state={verifyState} />
        <Field label={k.reviewNote} htmlFor="reviewNote">
          <Textarea id="reviewNote" name="reviewNote" rows={2} maxLength={600} />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="success">
          {k.verify}
        </SubmitButton>
      </form>

      <form action={rejectAction} className="space-y-3 border-t border-line pt-4">
        <input type="hidden" name="kycId" value={kycId} />
        <ErrorAlert state={rejectState} />
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {k.reject}
        </SubmitButton>
      </form>
    </div>
  );
}
