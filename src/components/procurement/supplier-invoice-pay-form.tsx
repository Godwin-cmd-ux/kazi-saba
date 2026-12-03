"use client";

import { useActionState, useState } from "react";
import { paySupplierInvoiceAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { desktopBridge } from "@/lib/desktop/bridge";

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = text.lastIndexOf("Error: ");
  return marker >= 0 ? text.slice(marker + 7) : text;
}

export function SupplierInvoicePayForm({
  t,
  invoiceId,
  onPaid,
}: {
  t: Dictionary;
  invoiceId: string;
  onPaid?: () => void;
}) {
  const n = t.procurement.invoices;
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    paySupplierInvoiceAction,
    initialProcState,
  );
  const [paymentMethod, setPaymentMethod] = useState("BANK_TRANSFER");
  const [paymentReference, setPaymentReference] = useState("");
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
            await bridge.paySupplierInvoice({
              id: invoiceId,
              paymentMethod,
              paymentReference,
            });
            onPaid?.();
          } catch (error) {
            setOfflineMessage(errorMessage(error));
          } finally {
            setSaving(false);
          }
        })();
      }}
    >
      <input type="hidden" name="invoiceId" value={invoiceId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {offlineMessage ? <ActionErrorToast message={offlineMessage} /> : null}
      <Field label={n.paymentMethod} htmlFor="paymentMethod" required>
        <Select
          id="paymentMethod"
          name="paymentMethod"
          value={paymentMethod}
          onChange={(event) => setPaymentMethod(event.currentTarget.value)}
          required
        >
          <option value="BANK_TRANSFER">{n.paymentMethods.BANK_TRANSFER}</option>
          <option value="MOBILE_MONEY">{n.paymentMethods.MOBILE_MONEY}</option>
          <option value="CHEQUE">{n.paymentMethods.CHEQUE}</option>
          <option value="CASH">{n.paymentMethods.CASH}</option>
        </Select>
      </Field>
      <Field label={n.paymentReference} htmlFor="paymentReference">
        <Input
          id="paymentReference"
          name="paymentReference"
          maxLength={100}
          value={paymentReference}
          onChange={(event) => setPaymentReference(event.currentTarget.value)}
        />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {saving ? t.common.loading : n.pay}
      </SubmitButton>
    </form>
  );
}
