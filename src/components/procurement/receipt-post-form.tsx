"use client";

import { useActionState } from "react";
import { postGoodsReceiptAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

export function ReceiptPostForm({ t, receiptId }: { t: Dictionary; receiptId: string }) {
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    postGoodsReceiptAction,
    initialProcState,
  );

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="receiptId" value={receiptId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Field label={t.procurement.receipts.inspectionNote} htmlFor="inspectionNote">
        <Textarea id="inspectionNote" name="inspectionNote" rows={2} />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="success">
        {t.procurement.receipts.post}
      </SubmitButton>
    </form>
  );
}
