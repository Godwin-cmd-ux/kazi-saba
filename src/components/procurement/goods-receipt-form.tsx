"use client";

import { useActionState, useState } from "react";
import { createGoodsReceiptAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import { toDateInput, todayUtc } from "@/lib/hr/format";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

type PoLine = { id: string; description: string; ordered: number; remaining: number };
type Po = { id: string; label: string; lines: PoLine[] };

export function GoodsReceiptForm({ t, purchaseOrders }: { t: Dictionary; purchaseOrders: Po[] }) {
  const r = t.procurement.receipts;
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    createGoodsReceiptAction,
    initialProcState,
  );
  const [poId, setPoId] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const selected = purchaseOrders.find((po) => po.id === poId);

  const setQuantity = (lineId: string, value: string) => {
    setQuantities((prev) => ({ ...prev, [lineId]: value }));
  };

  return (
    <form action={formAction} className="space-y-5">
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={r.selectPo} htmlFor="poId" required hint={r.selectPoHint} className="sm:col-span-2">
            <Select
              id="poId"
              name="poId"
              value={poId}
              onChange={(event) => {
                setPoId(event.target.value);
                setQuantities({});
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
          <Field label={r.receivedAt} htmlFor="receivedAt" required>
            <Input id="receivedAt" name="receivedAt" type="date" defaultValue={toDateInput(todayUtc())} required />
          </Field>
          <Field label={r.deliveryNote} htmlFor="deliveryNoteRef">
            <Input id="deliveryNoteRef" name="deliveryNoteRef" maxLength={80} />
          </Field>
          <Field label={r.notes} htmlFor="receiptNotes" className="sm:col-span-2">
            <Textarea id="receiptNotes" name="notes" rows={2} />
          </Field>
        </div>
      </section>

      {selected ? (
        <section className="card">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{r.lines}</h2>
            <p className="mt-0.5 text-[11.5px] text-muted">{selected.label}</p>
          </div>
          <div className="space-y-3 p-4 sm:p-5">
            {selected.lines.map((line) => (
              <div
                key={line.id}
                className="grid gap-2 rounded-lg border border-line bg-canvas/40 p-3 sm:grid-cols-[1fr_90px_90px_150px] sm:items-end"
              >
                <input type="hidden" name="receiptLineId" value={line.id} />
                <p className="truncate text-[12.5px] font-semibold text-navy">{line.description}</p>
                <p className="text-[11.5px] text-muted">
                  {r.ordered}: <span className="font-semibold text-ink">{line.ordered}</span>
                </p>
                <p className="text-[11.5px] text-muted">
                  {r.remaining}: <span className="font-semibold text-ink">{line.remaining}</span>
                </p>
                <Field label={r.receivedNow} htmlFor={`qty-${line.id}`}>
                  <Input
                    id={`qty-${line.id}`}
                    name="receiptLineQuantity"
                    type="number"
                    step="0.001"
                    min="0"
                    max={line.remaining}
                    inputMode="decimal"
                    value={quantities[line.id] ?? ""}
                    onChange={(event) => setQuantity(line.id, event.target.value)}
                    placeholder="0"
                  />
                </Field>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="sm:w-60 sm:ml-auto">
        <SubmitButton pendingLabel={t.common.loading} variant="navy">
          {r.new}
        </SubmitButton>
      </div>
    </form>
  );
}
