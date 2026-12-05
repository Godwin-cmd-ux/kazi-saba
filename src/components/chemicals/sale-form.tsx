"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { createSaleAction } from "@/app/(app)/chemicals/actions";
import { initialChemState, type ChemActionState } from "@/lib/chemicals/form-state";
import { formatQty } from "@/lib/chemicals/format";
import { toDateInput, todayUtc } from "@/lib/hr/format";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";

type BatchOption = {
  id: string;
  label: string;
  available: number;
  unitLabel: string;
};

export function SaleForm({
  t,
  batches,
  defaultBatchId,
  cancelHref,
}: {
  t: Dictionary;
  batches: BatchOption[];
  defaultBatchId?: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<ChemActionState, FormData>(
    createSaleAction,
    initialChemState,
  );
  const router = useRouter();
  const { toast } = useToast();
  const [offlineState, setOfflineState] = useState<ChemActionState>(initialChemState);
  const errors = offlineState.fieldErrors ?? state.fieldErrors ?? {};
  const message =
    offlineState.status === "error" ? offlineState.message : state.status === "error" ? state.message : undefined;
  const [batchId, setBatchId] = useState(defaultBatchId ?? "");
  const selected = batches.find((batch) => batch.id === batchId);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    const bridge = desktopBridge();
    if (!bridge) return;
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const value = (key: string) => {
      const entry = form.get(key);
      return typeof entry === "string" ? entry.trim() : "";
    };
    try {
      await bridge.saveChemicalSale({
        saleDate: value("saleDate"),
        customerName: value("customerName"),
        customerContact: value("customerContact") || null,
        batchId: value("batchId"),
        quantity: Number(value("quantity")),
        unitPriceTzs: Number(value("unitPriceTzs")),
        notes: value("notes") || null,
      });
      // Offline the sale register cannot be fetched, so confirm the local save
      // in place; the outbox uploads it when the connection returns.
      if (await desktopIsOffline()) {
        toast("success", t.chemicals.savedOffline);
        element.reset();
        setBatchId("");
        return;
      }
      router.push("/chemicals/sales");
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      const marker = text.lastIndexOf("Error: ");
      setOfflineState({ status: "error", message: marker >= 0 ? text.slice(marker + 7) : text });
    }
  }

  return (
    <form action={formAction} onSubmit={onSubmit} className="space-y-5" noValidate>
      {message ? <ActionErrorToast message={message} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={t.chemicals.sales.date} htmlFor="saleDate" required error={errors.saleDate?.[0]}>
            <Input
              id="saleDate"
              name="saleDate"
              type="date"
              defaultValue={toDateInput(todayUtc())}
              invalid={Boolean(errors.saleDate)}
              required
            />
          </Field>
          <Field label={t.chemicals.sales.customer} htmlFor="customerName" required error={errors.customerName?.[0]}>
            <Input id="customerName" name="customerName" invalid={Boolean(errors.customerName)} required />
          </Field>
          <Field label={t.chemicals.sales.contact} htmlFor="customerContact" error={errors.customerContact?.[0]}>
            <Input id="customerContact" name="customerContact" invalid={Boolean(errors.customerContact)} />
          </Field>
          <Field
            label={t.chemicals.sales.batch}
            htmlFor="batchId"
            required
            error={errors.batchId?.[0]}
            hint={
              selected
                ? `${t.chemicals.sales.available}: ${formatQty(selected.available)} ${selected.unitLabel}`
                : undefined
            }
          >
            <Select
              id="batchId"
              name="batchId"
              value={batchId}
              onChange={(event) => setBatchId(event.target.value)}
              invalid={Boolean(errors.batchId)}
              required
            >
              <option value="">{t.management.fields.selectOption}</option>
              {batches.map((batch) => (
                <option key={batch.id} value={batch.id}>
                  {batch.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.chemicals.sales.quantity} htmlFor="quantity" required error={errors.quantity?.[0]}>
            <Input
              id="quantity"
              name="quantity"
              type="number"
              step="0.001"
              min="0"
              inputMode="decimal"
              invalid={Boolean(errors.quantity)}
              required
            />
          </Field>
          <Field label={t.chemicals.sales.unitPrice} htmlFor="unitPriceTzs" required error={errors.unitPriceTzs?.[0]}>
            <Input
              id="unitPriceTzs"
              name="unitPriceTzs"
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              invalid={Boolean(errors.unitPriceTzs)}
              required
            />
          </Field>
          <Field label={t.chemicals.sales.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={2} invalid={Boolean(errors.notes)} />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{t.chemicals.sales.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
