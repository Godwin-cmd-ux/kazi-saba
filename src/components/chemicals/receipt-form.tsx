"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { createReceiptAction } from "@/app/(app)/chemicals/actions";
import { initialChemState, type ChemActionState } from "@/lib/chemicals/form-state";
import { toDateInput, todayUtc } from "@/lib/hr/format";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

type Row = { key: number; chemicalId: string; locationId: string };

export function ReceiptForm({
  t,
  chemicals,
  locations,
  cancelHref,
}: {
  t: Dictionary;
  chemicals: { id: string; label: string; defaultLocationId: string | null }[];
  locations: { id: string; label: string }[];
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<ChemActionState, FormData>(
    createReceiptAction,
    initialChemState,
  );
  const errors = state.fieldErrors ?? {};
  const [rows, setRows] = useState<Row[]>([{ key: 1, chemicalId: "", locationId: "" }]);
  const [nextKey, setNextKey] = useState(2);

  const addRow = () => {
    setRows((prev) => [...prev, { key: nextKey, chemicalId: "", locationId: "" }]);
    setNextKey((key) => key + 1);
  };
  const removeRow = (key: number) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((row) => row.key !== key) : prev));
  };
  const setChemical = (key: number, chemicalId: string) => {
    const defaultLocationId = chemicals.find((chemical) => chemical.id === chemicalId)?.defaultLocationId;
    setRows((prev) =>
      prev.map((row) =>
        row.key === key
          ? { ...row, chemicalId, locationId: defaultLocationId ?? row.locationId }
          : row,
      ),
    );
  };
  const setLocation = (key: number, locationId: string) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, locationId } : row)));
  };

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={t.chemicals.receipts.date} htmlFor="receivedDate" required error={errors.receivedDate?.[0]}>
            <Input
              id="receivedDate"
              name="receivedDate"
              type="date"
              defaultValue={toDateInput(todayUtc())}
              invalid={Boolean(errors.receivedDate)}
              required
            />
          </Field>
          <Field label={t.chemicals.receipts.supplier} htmlFor="supplierName" required error={errors.supplierName?.[0]}>
            <Input id="supplierName" name="supplierName" invalid={Boolean(errors.supplierName)} required />
          </Field>
          <Field label={t.chemicals.receipts.deliveryNote} htmlFor="deliveryNoteRef" error={errors.deliveryNoteRef?.[0]}>
            <Input id="deliveryNoteRef" name="deliveryNoteRef" invalid={Boolean(errors.deliveryNoteRef)} />
          </Field>
          <Field label={t.chemicals.receipts.notes} htmlFor="notes" error={errors.notes?.[0]}>
            <Textarea id="notes" name="notes" rows={2} invalid={Boolean(errors.notes)} />
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="section-title">{t.chemicals.receipts.lines}</h2>
            <p className="mt-0.5 text-[11.5px] text-muted">{t.chemicals.receipts.totalLines}</p>
          </div>
          <button type="button" onClick={addRow} className={buttonClasses({ variant: "secondary" })}>
            <Plus className="h-4 w-4" aria-hidden />
            {t.chemicals.receipts.addLine}
          </button>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          {rows.map((row, index) => (
            <div key={row.key} className="rounded-xl border border-line bg-canvas/40 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
                  {t.chemicals.receipts.lines} {index + 1}
                </p>
                {rows.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => removeRow(row.key)}
                    className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-danger hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    {t.chemicals.receipts.removeLine}
                  </button>
                ) : null}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Field label={t.chemicals.receipts.lineChemical} htmlFor={`lineChemicalId-${row.key}`} required>
                  <Select
                    id={`lineChemicalId-${row.key}`}
                    name="lineChemicalId"
                    value={row.chemicalId}
                    onChange={(event) => setChemical(row.key, event.target.value)}
                    required
                  >
                    <option value="">{t.management.fields.selectOption}</option>
                    {chemicals.map((chemical) => (
                      <option key={chemical.id} value={chemical.id}>
                        {chemical.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t.chemicals.receipts.lineBatchNumber} htmlFor={`lineBatchNumber-${row.key}`} required>
                  <Input
                    id={`lineBatchNumber-${row.key}`}
                    name="lineBatchNumber"
                    maxLength={40}
                    required
                  />
                </Field>
                <Field label={t.chemicals.receipts.lineLocation} htmlFor={`lineLocationId-${row.key}`} required>
                  <Select
                    id={`lineLocationId-${row.key}`}
                    name="lineLocationId"
                    value={row.locationId}
                    onChange={(event) => setLocation(row.key, event.target.value)}
                    required
                  >
                    <option value="">{t.management.fields.selectOption}</option>
                    {locations.map((location) => (
                      <option key={location.id} value={location.id}>
                        {location.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t.chemicals.receipts.lineQuantity} htmlFor={`lineQuantity-${row.key}`} required>
                  <Input
                    id={`lineQuantity-${row.key}`}
                    name="lineQuantity"
                    type="number"
                    step="0.001"
                    min="0"
                    inputMode="decimal"
                    required
                  />
                </Field>
                <Field label={t.chemicals.receipts.lineExpiry} htmlFor={`lineExpiryDate-${row.key}`}>
                  <Input id={`lineExpiryDate-${row.key}`} name="lineExpiryDate" type="date" />
                </Field>
                <Field label={t.chemicals.receipts.lineSds} htmlFor={`lineSdsVersion-${row.key}`}>
                  <Input id={`lineSdsVersion-${row.key}`} name="lineSdsVersion" />
                </Field>
                <Field label={t.chemicals.receipts.lineCost} htmlFor={`lineUnitCost-${row.key}`}>
                  <Input
                    id={`lineUnitCost-${row.key}`}
                    name="lineUnitCost"
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                  />
                </Field>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{t.chemicals.receipts.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
