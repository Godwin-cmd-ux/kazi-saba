"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { createRequisitionAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import { toDateInput, todayUtc, formatTzs } from "@/lib/hr/format";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = text.lastIndexOf("Error: ");
  return marker >= 0 ? text.slice(marker + 7) : text;
}

type Row = { key: number; description: string; quantity: string; unit: string; unitPrice: string };

function lineTotal(row: Row): number {
  const quantity = Number(row.quantity);
  const price = Number(row.unitPrice);
  if (!Number.isFinite(quantity) || !Number.isFinite(price)) return 0;
  return quantity * price;
}

export function RequisitionForm({
  t,
  departments,
  cancelHref,
}: {
  t: Dictionary;
  departments: { id: string; label: string }[];
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    createRequisitionAction,
    initialProcState,
  );
  const errors = state.fieldErrors ?? {};
  const r = t.procurement.requisitions;
  const [rows, setRows] = useState<Row[]>([
    { key: 1, description: "", quantity: "", unit: "", unitPrice: "" },
  ]);
  const [nextKey, setNextKey] = useState(2);

  const addRow = () => {
    setRows((prev) => [...prev, { key: nextKey, description: "", quantity: "", unit: "", unitPrice: "" }]);
    setNextKey((key) => key + 1);
  };
  const removeRow = (key: number) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((row) => row.key !== key) : prev));
  };
  const setField = (key: number, field: keyof Omit<Row, "key">, value: string) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, [field]: value } : row)));
  };
  const total = rows.reduce((sum, row) => sum + lineTotal(row), 0);
  const router = useRouter();
  const { toast } = useToast();
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);

  return (
    <form
      action={formAction}
      className="space-y-5"
      noValidate
      onSubmit={(event) => {
        const bridge = desktopBridge();
        if (!bridge) return;
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const value = (key: string) => {
          const entry = data.get(key);
          return typeof entry === "string" ? entry : "";
        };
        void (async () => {
          try {
            const created = await bridge.saveRequisition({
              requestDate: value("requestDate"),
              neededBy: value("neededBy"),
              departmentId: value("departmentId"),
              purpose: value("purpose"),
              justification: value("justification"),
              priority: value("priority") === "URGENT" ? "URGENT" : "NORMAL",
              notes: value("notes"),
              lines: rows
                .filter((row) => row.description.trim() || row.quantity || row.unitPrice)
                .map((row) => ({
                  description: row.description,
                  quantity: Number(row.quantity),
                  unit: row.unit,
                  unitPrice: Number(row.unitPrice),
                })),
            });
            // Offline the requisition file cannot be fetched, so confirm the local
            // save in place; the outbox uploads it when the connection returns.
            if (await desktopIsOffline()) {
              toast("success", t.procurement.savedOffline);
              return;
            }
            router.push(`/procurement/requisitions/${created.id}`);
          } catch (error) {
            setOfflineMessage(errorMessage(error));
          }
        })();
      }}
    >
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {offlineMessage ? <ActionErrorToast message={offlineMessage} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={r.requestDate} htmlFor="requestDate" required error={errors.requestDate?.[0]}>
            <Input
              id="requestDate"
              name="requestDate"
              type="date"
              defaultValue={toDateInput(todayUtc())}
              required
            />
          </Field>
          <Field label={r.neededBy} htmlFor="neededBy" error={errors.neededBy?.[0]}>
            <Input id="neededBy" name="neededBy" type="date" />
          </Field>
          <Field label={r.department} htmlFor="departmentId" error={errors.departmentId?.[0]}>
            <Select id="departmentId" name="departmentId" defaultValue="">
              <option value="">{t.management.fields.selectOption}</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={r.priority} htmlFor="priority" error={errors.priority?.[0]}>
            <Select id="priority" name="priority" defaultValue="NORMAL">
              <option value="NORMAL">{r.priorities.NORMAL}</option>
              <option value="URGENT">{r.priorities.URGENT}</option>
            </Select>
          </Field>
          <Field label={r.purpose} htmlFor="purpose" required error={errors.purpose?.[0]} className="sm:col-span-2">
            <Input id="purpose" name="purpose" maxLength={200} required invalid={Boolean(errors.purpose)} />
          </Field>
          <Field label={r.justification} htmlFor="justification" error={errors.justification?.[0]} className="sm:col-span-2">
            <Textarea id="justification" name="justification" rows={2} />
          </Field>
          <Field label={r.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={2} />
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="section-title">{r.lines}</h2>
            <p className="mt-0.5 text-[11.5px] text-muted">
              {r.totalEstimate}: <span className="font-semibold text-navy">{formatTzs(total)}</span>
            </p>
          </div>
          <button type="button" onClick={addRow} className={buttonClasses({ variant: "secondary" })}>
            <Plus className="h-4 w-4" aria-hidden />
            {r.addLine}
          </button>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          {rows.map((row, index) => (
            <div key={row.key} className="rounded-xl border border-line bg-canvas/40 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
                  {r.lines} {index + 1}
                </p>
                {rows.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => removeRow(row.key)}
                    className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-danger hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    {r.removeLine}
                  </button>
                ) : null}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label={r.lineDescription} htmlFor={`lineDescription-${row.key}`} required className="lg:col-span-2">
                  <Input
                    id={`lineDescription-${row.key}`}
                    name="lineDescription"
                    maxLength={200}
                    value={row.description}
                    onChange={(event) => setField(row.key, "description", event.target.value)}
                    required
                  />
                </Field>
                <Field label={r.lineQuantity} htmlFor={`lineQuantity-${row.key}`} required>
                  <Input
                    id={`lineQuantity-${row.key}`}
                    name="lineQuantity"
                    type="number"
                    step="0.001"
                    min="0"
                    inputMode="decimal"
                    value={row.quantity}
                    onChange={(event) => setField(row.key, "quantity", event.target.value)}
                    required
                  />
                </Field>
                <Field label={r.lineUnit} htmlFor={`lineUnit-${row.key}`}>
                  <Input
                    id={`lineUnit-${row.key}`}
                    name="lineUnit"
                    maxLength={20}
                    value={row.unit}
                    onChange={(event) => setField(row.key, "unit", event.target.value)}
                  />
                </Field>
                <Field label={r.lineUnitPrice} htmlFor={`lineUnitPrice-${row.key}`} required>
                  <Input
                    id={`lineUnitPrice-${row.key}`}
                    name="lineUnitPrice"
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    value={row.unitPrice}
                    onChange={(event) => setField(row.key, "unitPrice", event.target.value)}
                    required
                  />
                </Field>
                <div className="flex items-end sm:col-span-2 lg:col-span-3">
                  <p className="w-full rounded-lg bg-white px-3 py-2 text-[12px] text-muted ring-1 ring-line">
                    {r.lineTotal}: <span className="font-semibold text-navy">{formatTzs(lineTotal(row))}</span>
                  </p>
                </div>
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
          <SubmitButton pendingLabel={t.common.loading}>{r.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
