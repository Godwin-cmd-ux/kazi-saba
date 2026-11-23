"use client";

import { useActionState } from "react";
import { approvePurchaseAction, rejectPurchaseAction } from "@/app/(app)/gold/actions";
import { initialGoldState, type GoldActionState } from "@/lib/gold/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

function ErrorAlert({ state }: { state: GoldActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export function PurchaseDecision({ t, purchaseId }: { t: Dictionary; purchaseId: string }) {
  const p = t.gold.purchases;
  const [approveState, approveAction] = useActionState<GoldActionState, FormData>(
    approvePurchaseAction,
    initialGoldState,
  );
  const [rejectState, rejectAction] = useActionState<GoldActionState, FormData>(
    rejectPurchaseAction,
    initialGoldState,
  );

  return (
    <div className="space-y-4">
      <form action={approveAction} className="space-y-3">
        <input type="hidden" name="purchaseId" value={purchaseId} />
        <ErrorAlert state={approveState} />
        <SubmitButton pendingLabel={t.common.loading} variant="success">
          {p.approve}
        </SubmitButton>
      </form>

      <form action={rejectAction} className="space-y-3 border-t border-line pt-4">
        <input type="hidden" name="purchaseId" value={purchaseId} />
        <ErrorAlert state={rejectState} />
        <Field label={p.rejectNote} htmlFor="rejectionNote">
          <Textarea id="rejectionNote" name="rejectionNote" rows={2} maxLength={600} />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {p.reject}
        </SubmitButton>
      </form>
    </div>
  );
}
