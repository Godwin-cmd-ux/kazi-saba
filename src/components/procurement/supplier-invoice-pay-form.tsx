"use client";

import { useActionState } from "react";
import { paySupplierInvoiceAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

export function SupplierInvoicePayForm({ t, invoiceId }: { t: Dictionary; invoiceId: string }) {
  const n = t.procurement.invoices;
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    paySupplierInvoiceAction,
    initialProcState,
  );

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Field label={n.paymentMethod} htmlFor="paymentMethod" required>
        <Select id="paymentMethod" name="paymentMethod" defaultValue="BANK_TRANSFER" required>
          <option value="BANK_TRANSFER">{n.paymentMethods.BANK_TRANSFER}</option>
          <option value="MOBILE_MONEY">{n.paymentMethods.MOBILE_MONEY}</option>
          <option value="CHEQUE">{n.paymentMethods.CHEQUE}</option>
          <option value="CASH">{n.paymentMethods.CASH}</option>
        </Select>
      </Field>
      <Field label={n.paymentReference} htmlFor="paymentReference">
        <Input id="paymentReference" name="paymentReference" maxLength={100} />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {n.pay}
      </SubmitButton>
    </form>
  );
}
