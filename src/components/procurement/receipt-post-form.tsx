"use client";

import { useActionState, useState } from "react";
import { postGoodsReceiptAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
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

export function ReceiptPostForm({
  t,
  receiptId,
  onPosted,
}: {
  t: Dictionary;
  receiptId: string;
  onPosted?: () => void;
}) {
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    postGoodsReceiptAction,
    initialProcState,
  );
  const [inspectionNote, setInspectionNote] = useState("");
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={(event) => {
        const bridge = desktopBridge();
        if (!bridge) return;
        event.preventDefault();
        setOfflineMessage(null);
        setSaving(true);
        void (async () => {
          try {
            await bridge.postGoodsReceipt({ id: receiptId, inspectionNote });
            onPosted?.();
          } catch (error) {
            setOfflineMessage(errorMessage(error));
          } finally {
            setSaving(false);
          }
        })();
      }}
    >
      <input type="hidden" name="receiptId" value={receiptId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {offlineMessage ? <ActionErrorToast message={offlineMessage} /> : null}
      <Field label={t.procurement.receipts.inspectionNote} htmlFor="inspectionNote">
        <Textarea
          id="inspectionNote"
          name="inspectionNote"
          rows={2}
          value={inspectionNote}
          onChange={(event) => setInspectionNote(event.currentTarget.value)}
        />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="success">
        {saving ? t.common.loading : t.procurement.receipts.post}
      </SubmitButton>
    </form>
  );
}
