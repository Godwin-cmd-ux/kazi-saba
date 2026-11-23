"use client";

import { useActionState } from "react";
import {
  approveSupplierInvoiceAction,
  rejectSupplierInvoiceAction,
} from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

function ErrorAlert({ state }: { state: ProcActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export function SupplierInvoiceDecision({ t, invoiceId }: { t: Dictionary; invoiceId: string }) {
  const n = t.procurement.invoices;
  const [approveState, approveAction] = useActionState<ProcActionState, FormData>(
    approveSupplierInvoiceAction,
    initialProcState,
  );
  const [rejectState, rejectAction] = useActionState<ProcActionState, FormData>(
    rejectSupplierInvoiceAction,
    initialProcState,
  );

  return (
    <div className="space-y-4">
      <form action={approveAction} className="space-y-3">
        <input type="hidden" name="invoiceId" value={invoiceId} />
        <ErrorAlert state={approveState} />
        <SubmitButton pendingLabel={t.common.loading} variant="success">
          {n.approve}
        </SubmitButton>
      </form>

      <form action={rejectAction} className="space-y-3 border-t border-line pt-4">
        <input type="hidden" name="invoiceId" value={invoiceId} />
        <ErrorAlert state={rejectState} />
        <Field label={n.rejectNote} htmlFor="rejectionNote">
          <Textarea id="rejectionNote" name="rejectionNote" rows={2} />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {n.reject}
        </SubmitButton>
      </form>
    </div>
  );
}
