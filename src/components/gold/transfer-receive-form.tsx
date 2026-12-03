"use client";

import { useActionState, useId, useState } from "react";
import { receiveTransferAction } from "@/app/(app)/gold/actions";
import { initialGoldState, type GoldActionState } from "@/lib/gold/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { desktopBridge } from "@/lib/desktop/bridge";

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = text.lastIndexOf("Error: ");
  return marker >= 0 ? text.slice(marker + 7) : text;
}

export function TransferReceiveForm({
  t,
  transferId,
  returnTo,
  onReceived,
}: {
  t: Dictionary;
  transferId: string;
  returnTo?: string;
  onReceived?: () => void;
}) {
  const tr = t.gold.transfers;
  const noteId = useId();
  const [state, formAction] = useActionState<GoldActionState, FormData>(
    receiveTransferAction,
    initialGoldState,
  );
  const [receiveNote, setReceiveNote] = useState("");
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);

  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={(event) => {
        const bridge = desktopBridge();
        if (!bridge) return;
        event.preventDefault();
        void (async () => {
          try {
            await bridge.receiveGoldTransfer({ id: transferId, receiveNote });
            onReceived?.();
          } catch (error) {
            setOfflineMessage(errorMessage(error));
          }
        })();
      }}
    >
      <input type="hidden" name="transferId" value={transferId} />
      <input type="hidden" name="returnTo" value={returnTo ?? ""} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {offlineMessage ? <ActionErrorToast message={offlineMessage} /> : null}
      <Field label={tr.receiveNote} htmlFor={noteId}>
        <Textarea
          id={noteId}
          name="receiveNote"
          rows={2}
          maxLength={600}
          value={receiveNote}
          onChange={(event) => setReceiveNote(event.currentTarget.value)}
        />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {tr.receive}
      </SubmitButton>
    </form>
  );
}
