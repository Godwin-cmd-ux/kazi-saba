"use client";

import { useActionState, useState } from "react";
import { createSupplierInvoiceAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import { toDateInput, todayUtc, formatTzs } from "@/lib/hr/format";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

type Po = { id: string; label: string; available: number };

export function SupplierInvoiceForm({
  t,
  purchaseOrders,
  defaultPoId,
}: {
  t: Dictionary;
  purchaseOrders: Po[];
  defaultPoId?: string;
}) {
  const n = t.procurement.invoices;
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    createSupplierInvoiceAction,
    initialProcState,
  );
  const initial = defaultPoId && purchaseOrders.some((po) => po.id === defaultPoId) ? defaultPoId : "";
  const [poId, setPoId] = useState(initial);
  const [amount, setAmount] = useState(() => {
    const po = purchaseOrders.find((entry) => entry.id === initial);
    return po ? po.available.toFixed(2) : "";
  });
  const selected = purchaseOrders.find((po) => po.id === poId);

  return (
    <form action={formAction} className="space-y-5">
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={n.selectPo} htmlFor="poId" required className="sm:col-span-2">
            <Select
              id="poId"
              name="poId"
              value={poId}
              onChange={(event) => {
                const next = event.target.value;
                setPoId(next);
                const po = purchaseOrders.find((entry) => entry.id === next);
                setAmount(po ? po.available.toFixed(2) : "");
              }}
              required
            >
              <option value="">{t.management.fields.selectOption}</option>
              {purchaseOrders.map((po) => (
                <option key={po.id} value={po.id}>
                  {po.label}
                </option>
              ))}
            </Select>
          </Field>
          {selected ? (
            <p className="rounded-lg bg-canvas px-3 py-2 text-[12px] text-muted sm:col-span-2">
              {n.receivable}: <span className="font-semibold text-navy">{formatTzs(selected.available)}</span>
            </p>
          ) : null}
          <Field label={n.invoiceNumber} htmlFor="invoiceNumber" required>
            <Input id="invoiceNumber" name="invoiceNumber" maxLength={80} required />
          </Field>
          <Field label={n.invoiceDate} htmlFor="invoiceDate" required>
            <Input id="invoiceDate" name="invoiceDate" type="date" defaultValue={toDateInput(todayUtc())} required />
          </Field>
          <Field label={n.amount} htmlFor="amount" required>
            <Input
              id="amount"
              name="amount"
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
            />
          </Field>
          <Field label={n.notes} htmlFor="invoiceNotes" className="sm:col-span-2">
            <Textarea id="invoiceNotes" name="notes" rows={2} />
          </Field>
        </div>
      </section>

      <div className="sm:w-60 sm:ml-auto">
        <SubmitButton pendingLabel={t.common.loading} variant="navy">
          {n.new}
        </SubmitButton>
      </div>
    </form>
  );
}
