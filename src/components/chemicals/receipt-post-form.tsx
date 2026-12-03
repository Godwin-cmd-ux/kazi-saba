"use client";

import { useActionState, useState } from "react";
import { postReceiptAction } from "@/app/(app)/chemicals/actions";
import { initialChemState, type ChemActionState } from "@/lib/chemicals/form-state";
import type { Dictionary } from "@/i18n";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { desktopBridge } from "@/lib/desktop/bridge";

export function ReceiptPostForm({
  t,
  receiptId,
  onPosted,
}: {
  t: Dictionary;
  receiptId: string;
  onPosted?: () => void;
}) {
  const [state, formAction] = useActionState<ChemActionState, FormData>(
    postReceiptAction,
    initialChemState,
  );
  const [offlineState, setOfflineState] = useState<ChemActionState>(initialChemState);
  const message =
    offlineState.status === "error" ? offlineState.message : state.status === "error" ? state.message : undefined;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    const bridge = desktopBridge();
    if (!bridge) return;
    event.preventDefault();
    try {
      await bridge.postChemicalReceipt({ receiptId });
      onPosted?.();
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      const marker = text.lastIndexOf("Error: ");
      setOfflineState({ status: "error", message: marker >= 0 ? text.slice(marker + 7) : text });
    }
  }

  return (
    <form action={formAction} onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="receiptId" value={receiptId} />
      {message ? <ActionErrorToast message={message} /> : null}
      <SubmitButton pendingLabel={t.common.loading} variant="success">
        {t.chemicals.receipts.post}
      </SubmitButton>
    </form>
  );
}
