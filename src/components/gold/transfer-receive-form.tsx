"use client";

import { useActionState, useId } from "react";
import { receiveTransferAction } from "@/app/(app)/gold/actions";
import { initialGoldState, type GoldActionState } from "@/lib/gold/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

export function TransferReceiveForm({ t, transferId, returnTo }: { t: Dictionary; transferId: string; returnTo?: string }) {
  const tr = t.gold.transfers;
  const noteId = useId();
  const [state, formAction] = useActionState<GoldActionState, FormData>(
    receiveTransferAction,
    initialGoldState,
  );

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="transferId" value={transferId} />
      <input type="hidden" name="returnTo" value={returnTo ?? ""} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Field label={tr.receiveNote} htmlFor={noteId}>
        <Textarea id={noteId} name="receiveNote" rows={2} maxLength={600} />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {tr.receive}
      </SubmitButton>
    </form>
  );
}
