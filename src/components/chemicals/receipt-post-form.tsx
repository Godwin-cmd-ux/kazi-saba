"use client";

import { useActionState } from "react";
import { postReceiptAction } from "@/app/(app)/chemicals/actions";
import { initialChemState, type ChemActionState } from "@/lib/chemicals/form-state";
import type { Dictionary } from "@/i18n";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

export function ReceiptPostForm({ t, receiptId }: { t: Dictionary; receiptId: string }) {
  const [state, formAction] = useActionState<ChemActionState, FormData>(
    postReceiptAction,
    initialChemState,
  );

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="receiptId" value={receiptId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <SubmitButton pendingLabel={t.common.loading} variant="success">
        {t.chemicals.receipts.post}
      </SubmitButton>
    </form>
  );
}
