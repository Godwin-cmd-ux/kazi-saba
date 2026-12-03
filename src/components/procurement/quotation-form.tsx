"use client";

import { useActionState, useState } from "react";
import { recordQuotationAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import { toDateInput, todayUtc, formatTzs } from "@/lib/hr/format";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { desktopBridge } from "@/lib/desktop/bridge";

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = text.lastIndexOf("Error: ");
  return marker >= 0 ? text.slice(marker + 7) : text;
}

type Row = { key: number; description: string; quantity: string; unitPrice: string };

export function QuotationForm({
  t,
  rfqId,
  requisitionLines,
  suppliers,
  onRecorded,
}: {
  t: Dictionary;
  rfqId: string;
  requisitionLines: { description: string; quantity: number }[];
  suppliers: { id: string; label: string }[];
  onRecorded?: () => void;
}) {
  const r = t.procurement.rfqs;
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    recordQuotationAction,
    initialProcState,
  );
  const [rows, setRows] = useState<Row[]>(
    requisitionLines.map((line, index) => ({
      key: index + 1,
      description: line.description,
      quantity: String(line.quantity),
      unitPrice: "",
    })),
  );
  const [supplierId, setSupplierId] = useState("");
  const [receivedAt, setReceivedAt] = useState(toDateInput(todayUtc()));
  const [notes, setNotes] = useState("");
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const setPrice = (key: number, unitPrice: string) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, unitPrice } : row)));
  };
  const total = rows.reduce((sum, row) => {
    const quantity = Number(row.quantity);
    const price = Number(row.unitPrice);
    return Number.isFinite(quantity) && Number.isFinite(price) ? sum + quantity * price : sum;
  }, 0);

  return (
    <form
      action={formAction}
      className="space-y-4"
      onSubmit={(event) => {
        const bridge = desktopBridge();
        if (!bridge) return;
        event.preventDefault();
        setOfflineMessage(null);
        setSaving(true);
        void (async () => {
          try {
            await bridge.saveQuotation({
              rfqId,
              supplierId,
              receivedAt,
              notes,
              lines: rows.map((row) => ({
                description: row.description,
                quantity: Number(row.quantity),
                unitPrice: Number(row.unitPrice),
              })),
            });
            setRows((prev) => prev.map((row) => ({ ...row, unitPrice: "" })));
            setNotes("");
            onRecorded?.();
          } catch (error) {
            setOfflineMessage(errorMessage(error));
          } finally {
            setSaving(false);
          }
        })();
      }}
    >
      <input type="hidden" name="rfqId" value={rfqId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {offlineMessage ? <ActionErrorToast message={offlineMessage} /> : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={r.supplier} htmlFor="supplierId" required>
          <Select
            id="supplierId"
            name="supplierId"
            required
            value={supplierId}
            onChange={(event) => setSupplierId(event.currentTarget.value)}
          >
            <option value="">{t.management.fields.selectOption}</option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={r.receivedAt} htmlFor="receivedAt" required>
          <Input
            id="receivedAt"
            name="receivedAt"
            type="date"
            value={receivedAt}
            onChange={(event) => setReceivedAt(event.currentTarget.value)}
            required
          />
        </Field>
      </div>

      <div className="space-y-2">
        {rows.map((row) => (
          <div key={row.key} className="grid gap-2 rounded-lg border border-line bg-canvas/40 p-3 sm:grid-cols-[1fr_90px_150px_120px] sm:items-end">
            <div className="min-w-0">
              <p className="truncate text-[12.5px] font-semibold text-navy">{row.description || "—"}</p>
              <input type="hidden" name="quotationLineDescription" value={row.description} />
              <input type="hidden" name="quotationLineQuantity" value={row.quantity} />
              <p className="mt-0.5 text-[11px] text-muted">
                {t.procurement.requisitions.lineQuantity}: {row.quantity}
              </p>
            </div>
            <Field label={t.procurement.requisitions.lineUnitPrice} htmlFor={`price-${row.key}`}>
              <Input
                id={`price-${row.key}`}
                name="quotationLineUnitPrice"
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                value={row.unitPrice}
                onChange={(event) => setPrice(row.key, event.target.value)}
                required
              />
            </Field>
            <div className="hidden sm:block" />
            <p className="text-[12px] text-muted sm:text-right">
              {r.quotationTotal}: <span className="font-semibold text-navy">{formatTzs(Number(row.quantity) * Number(row.unitPrice || 0))}</span>
            </p>
          </div>
        ))}
      </div>

      <Field label={r.quotationNotes} htmlFor="quotationNotes">
        <Textarea
          id="quotationNotes"
          name="notes"
          rows={2}
          value={notes}
          onChange={(event) => setNotes(event.currentTarget.value)}
        />
      </Field>

      <div className="flex items-center justify-between gap-3 rounded-lg bg-canvas px-3 py-2">
        <span className="text-[12px] font-medium text-muted">{r.quotationTotal}</span>
        <span className="text-[13px] font-semibold text-navy">{formatTzs(total)}</span>
      </div>

      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {saving ? t.common.loading : r.recordTitle}
      </SubmitButton>
    </form>
  );
}
