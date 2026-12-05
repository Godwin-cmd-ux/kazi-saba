"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { createAdjustmentAction } from "@/app/(app)/chemicals/actions";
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

export function AdjustmentForm({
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
    createAdjustmentAction,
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
      await bridge.saveChemicalAdjustment({
        adjustmentDate: value("adjustmentDate"),
        batchId: value("batchId"),
        type: value("type") || "POSITIVE",
        quantity: Number(value("quantity")),
        reason: value("reason"),
      });
      // Offline the adjustment register cannot be fetched, so confirm the local
      // save in place; the outbox uploads it when the connection returns.
      if (await desktopIsOffline()) {
        toast("success", t.chemicals.savedOffline);
        element.reset();
        setBatchId("");
        return;
      }
      router.push("/chemicals/adjustments");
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
          <Field label={t.chemicals.adjustments.date} htmlFor="adjustmentDate" required error={errors.adjustmentDate?.[0]}>
            <Input
              id="adjustmentDate"
              name="adjustmentDate"
              type="date"
              defaultValue={toDateInput(todayUtc())}
              invalid={Boolean(errors.adjustmentDate)}
              required
            />
          </Field>
          <Field label={t.chemicals.adjustments.type} htmlFor="type" required error={errors.type?.[0]}>
            <Select id="type" name="type" defaultValue="POSITIVE" invalid={Boolean(errors.type)} required>
              <option value="POSITIVE">{t.chemicals.adjustments.types.POSITIVE}</option>
              <option value="NEGATIVE">{t.chemicals.adjustments.types.NEGATIVE}</option>
            </Select>
          </Field>
          <Field
            label={t.chemicals.adjustments.batch}
            htmlFor="batchId"
            required
            error={errors.batchId?.[0]}
            hint={
              selected
                ? `${t.chemicals.adjustments.available}: ${formatQty(selected.available)} ${selected.unitLabel}`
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
          <Field label={t.chemicals.adjustments.quantity} htmlFor="quantity" required error={errors.quantity?.[0]}>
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
          <Field
            label={t.chemicals.adjustments.reason}
            htmlFor="reason"
            required
            error={errors.reason?.[0]}
            className="sm:col-span-2"
          >
            <Textarea id="reason" name="reason" rows={3} invalid={Boolean(errors.reason)} required />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{t.chemicals.adjustments.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
