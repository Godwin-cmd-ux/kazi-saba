"use client";

import { useActionState, useState } from "react";
import { awardQuotationAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { desktopBridge } from "@/lib/desktop/bridge";

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = text.lastIndexOf("Error: ");
  return marker >= 0 ? text.slice(marker + 7) : text;
}

export function AwardForm({
  t,
  rfqId,
  quotationId,
  onAwarded,
}: {
  t: Dictionary;
  rfqId: string;
  quotationId: string;
  onAwarded?: (orderId: string | null) => void;
}) {
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    awardQuotationAction,
    initialProcState,
  );
  const [expectedDate, setExpectedDate] = useState("");
  const [notes, setNotes] = useState("");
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
            const order = await bridge.awardQuotation({ rfqId, quotationId, expectedDate, notes });
            setSaving(false);
            onAwarded?.(order.id);
          } catch (error) {
            setSaving(false);
            setOfflineMessage(errorMessage(error));
          }
        })();
      }}
    >
      <input type="hidden" name="rfqId" value={rfqId} />
      <input type="hidden" name="quotationId" value={quotationId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {offlineMessage ? <ActionErrorToast message={offlineMessage} /> : null}
      <Field label={t.procurement.purchaseOrders.expectedDate} htmlFor={`expected-${quotationId}`}>
        <Input
          id={`expected-${quotationId}`}
          name="expectedDate"
          type="date"
          value={expectedDate}
          onChange={(event) => setExpectedDate(event.currentTarget.value)}
        />
      </Field>
      <Field label={t.procurement.purchaseOrders.notes} htmlFor={`awardNotes-${quotationId}`}>
        <Textarea
          id={`awardNotes-${quotationId}`}
          name="notes"
          rows={2}
          value={notes}
          onChange={(event) => setNotes(event.currentTarget.value)}
        />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {saving ? t.common.loading : t.procurement.rfqs.award}
      </SubmitButton>
    </form>
  );
}
