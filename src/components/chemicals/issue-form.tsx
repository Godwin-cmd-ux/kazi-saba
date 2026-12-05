"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { createIssueAction } from "@/app/(app)/chemicals/actions";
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

type Row = { key: number; batchId: string };

export function IssueForm({
  t,
  batches,
  cancelHref,
}: {
  t: Dictionary;
  batches: BatchOption[];
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<ChemActionState, FormData>(
    createIssueAction,
    initialChemState,
  );
  const router = useRouter();
  const { toast } = useToast();
  const [offlineState, setOfflineState] = useState<ChemActionState>(initialChemState);
  const errors = offlineState.fieldErrors ?? state.fieldErrors ?? {};
  const message =
    offlineState.status === "error" ? offlineState.message : state.status === "error" ? state.message : undefined;
  const [rows, setRows] = useState<Row[]>([{ key: 1, batchId: "" }]);
  const [nextKey, setNextKey] = useState(2);

  const addRow = () => {
    setRows((prev) => [...prev, { key: nextKey, batchId: "" }]);
    setNextKey((key) => key + 1);
  };
  const removeRow = (key: number) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((row) => row.key !== key) : prev));
  };
  const setBatch = (key: number, batchId: string) => {
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, batchId } : row)));
  };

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
    const batchIds = form.getAll("lineBatchId");
    const quantities = form.getAll("lineQuantity");
    const lineAt = (list: FormDataEntryValue[], index: number) => {
      const entry = list[index];
      return typeof entry === "string" ? entry.trim() : "";
    };
    try {
      await bridge.saveChemicalIssue({
        issueDate: value("issueDate"),
        requestedFor: value("requestedFor"),
        purpose: value("purpose") || null,
        notes: value("notes") || null,
        lines: batchIds.map((_, index) => ({
          batchId: lineAt(batchIds, index),
          quantity: Number(lineAt(quantities, index)),
        })),
      });
      // Offline the issue register cannot be fetched, so confirm the local save
      // in place; the outbox uploads it when the connection returns.
      if (await desktopIsOffline()) {
        toast("success", t.chemicals.savedOffline);
        element.reset();
        setRows([{ key: nextKey, batchId: "" }]);
        setNextKey((key) => key + 1);
        return;
      }
      router.push("/chemicals/issues");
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
          <Field label={t.chemicals.issues.date} htmlFor="issueDate" required error={errors.issueDate?.[0]}>
            <Input
              id="issueDate"
              name="issueDate"
              type="date"
              defaultValue={toDateInput(todayUtc())}
              invalid={Boolean(errors.issueDate)}
              required
            />
          </Field>
          <Field
            label={t.chemicals.issues.requestedFor}
            htmlFor="requestedFor"
            required
            error={errors.requestedFor?.[0]}
          >
            <Input id="requestedFor" name="requestedFor" invalid={Boolean(errors.requestedFor)} required />
          </Field>
          <Field label={t.chemicals.issues.purpose} htmlFor="purpose" error={errors.purpose?.[0]}>
            <Input id="purpose" name="purpose" invalid={Boolean(errors.purpose)} />
          </Field>
          <Field label={t.chemicals.issues.notes} htmlFor="notes" error={errors.notes?.[0]}>
            <Textarea id="notes" name="notes" rows={2} invalid={Boolean(errors.notes)} />
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
          <div>
            <h2 className="section-title">{t.chemicals.issues.linesTitle}</h2>
            <p className="mt-0.5 text-[11.5px] text-muted">{t.chemicals.issues.reservedHint}</p>
          </div>
          <button type="button" onClick={addRow} className={buttonClasses({ variant: "secondary" })}>
            <Plus className="h-4 w-4" aria-hidden />
            {t.chemicals.issues.addLine}
          </button>
        </div>

        <div className="space-y-3 p-4 sm:p-5">
          {rows.map((row, index) => {
            const selected = batches.find((batch) => batch.id === row.batchId);
            return (
              <div key={row.key} className="rounded-xl border border-line bg-canvas/40 p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
                    {t.chemicals.issues.linesTitle} {index + 1}
                  </p>
                  {rows.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => removeRow(row.key)}
                      className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-danger hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      {t.chemicals.issues.removeLine}
                    </button>
                  ) : null}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={t.chemicals.stock.batch} htmlFor={`lineBatchId-${row.key}`} required>
                    <Select
                      id={`lineBatchId-${row.key}`}
                      name="lineBatchId"
                      value={row.batchId}
                      onChange={(event) => setBatch(row.key, event.target.value)}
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
                  <Field
                    label={t.chemicals.issues.requested}
                    htmlFor={`lineQuantity-${row.key}`}
                    required
                    hint={
                      selected
                        ? `${t.chemicals.issues.available}: ${formatQty(selected.available)} ${selected.unitLabel}`
                        : undefined
                    }
                  >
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
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{t.chemicals.issues.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
