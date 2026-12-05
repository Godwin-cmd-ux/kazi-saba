"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { createSupplierInvoiceAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import { toDateInput, todayUtc, formatTzs } from "@/lib/hr/format";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { purchaseOrderNumber } from "@/lib/procurement/format";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";

type Po = { id: string; label: string; available: number };

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = text.lastIndexOf("Error: ");
  return marker >= 0 ? text.slice(marker + 7) : text;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Approved, cleared orders with posted receipts and value still open. */
async function localInvoiceOptions(
  bridge: NonNullable<ReturnType<typeof desktopBridge>>,
): Promise<Po[]> {
  const [orders, orderLines, receipts, receiptLines, invoices, clearances, suppliers] =
    await Promise.all([
      bridge.listRecords({ resource: "PurchaseOrder", limit: 2000 }),
      bridge.listRecords({ resource: "PurchaseOrderLine", limit: 20000 }),
      bridge.listRecords({ resource: "GoodsReceipt", limit: 20000 }),
      bridge.listRecords({ resource: "GoodsReceiptLine", limit: 20000 }),
      bridge.listRecords({ resource: "SupplierInvoice", limit: 20000 }),
      bridge.listRecords({ resource: "FinanceClearance", limit: 5000 }),
      bridge.listRecords({ resource: "Supplier", limit: 5000 }),
    ]);
  const cleared = new Set(
    clearances
      .filter(
        (row) => asString(row.sourceType) === "purchase_order" && asString(row.status) === "CLEARED",
      )
      .map((row) => asString(row.sourceId)),
  );
  const postedIds = new Set(
    receipts.filter((row) => asString(row.status) === "POSTED").map((row) => asString(row.id)),
  );
  const prices = new Map(orderLines.map((line) => [asString(line.id), Number(line.unitPrice ?? 0)]));
  const receivedValue = new Map<string, number>();
  for (const line of receiptLines) {
    if (!postedIds.has(asString(line.receiptId))) continue;
    const poLineId = asString(line.poLineId);
    const value = Number(line.quantity ?? 0) * (prices.get(poLineId) ?? 0);
    receivedValue.set(poLineId, (receivedValue.get(poLineId) ?? 0) + value);
  }
  const supplierNames = new Map(suppliers.map((row) => [asString(row.id), asString(row.name)]));

  const result: Po[] = [];
  for (const order of orders) {
    const id = asString(order.id);
    if (asString(order.status) !== "APPROVED" || !cleared.has(id)) continue;
    const lines = orderLines.filter((line) => asString(line.poId) === id);
    const received = round2(
      lines.reduce((sum, line) => sum + (receivedValue.get(asString(line.id)) ?? 0), 0),
    );
    if (received <= 0) continue;
    const invoiced = round2(
      invoices
        .filter(
          (invoice) =>
            asString(invoice.poId) === id && asString(invoice.status) !== "REJECTED",
        )
        .reduce((sum, invoice) => sum + Number(invoice.amount ?? 0), 0),
    );
    const available = round2(received - invoiced);
    if (available <= 0) continue;
    const orderDate = order.orderDate instanceof Date
      ? order.orderDate
      : new Date(asString(order.orderDate));
    result.push({
      id,
      label: `${
        typeof order.seq === "number" ? purchaseOrderNumber(order.seq, orderDate) : "—"
      } · ${supplierNames.get(asString(order.supplierId)) ?? "—"}`,
      available,
    });
  }
  return result;
}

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
  const router = useRouter();
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    createSupplierInvoiceAction,
    initialProcState,
  );
  const initial = defaultPoId && purchaseOrders.some((po) => po.id === defaultPoId) ? defaultPoId : "";
  const [options, setOptions] = useState<Po[]>(purchaseOrders);
  const [poId, setPoId] = useState(initial);
  const [amount, setAmount] = useState(() => {
    const po = purchaseOrders.find((entry) => entry.id === initial);
    return po ? po.available.toFixed(2) : "";
  });
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(toDateInput(todayUtc()));
  const [notes, setNotes] = useState("");
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const selected = options.find((po) => po.id === poId);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const local = await localInvoiceOptions(bridge);
        if (cancelled) return;
        setOptions(local);
        const preferred = local.find((entry) => entry.id === (defaultPoId ?? poId));
        if (preferred) {
          setPoId(preferred.id);
          setAmount(preferred.available.toFixed(2));
        }
      } catch {
        // Fall back to the server-rendered options.
      }
    })();
    return () => {
      cancelled = true;
    };
    // Only the first render needs the local options.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { toast } = useToast();

  return (
    <form
      action={formAction}
      className="space-y-5"
      onSubmit={(event) => {
        const bridge = desktopBridge();
        if (!bridge) return;
        event.preventDefault();
        setOfflineMessage(null);
        setSaving(true);
        void (async () => {
          try {
            const created = await bridge.saveSupplierInvoice({
              poId,
              invoiceNumber,
              invoiceDate,
              amount: Number(amount),
              notes,
            });
            // Offline the invoice file cannot be fetched, so confirm the local
            // save in place; the outbox uploads it when the connection returns.
            if (await desktopIsOffline()) {
              toast("success", t.procurement.savedOffline);
              return;
            }
            router.push(`/procurement/invoices/${created.id}`);
          } catch (error) {
            setOfflineMessage(errorMessage(error));
          } finally {
            setSaving(false);
          }
        })();
      }}
    >
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {offlineMessage ? <ActionErrorToast message={offlineMessage} /> : null}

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
                const po = options.find((entry) => entry.id === next);
                setAmount(po ? po.available.toFixed(2) : "");
              }}
              required
            >
              <option value="">{t.management.fields.selectOption}</option>
              {options.map((po) => (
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
            <Input
              id="invoiceNumber"
              name="invoiceNumber"
              maxLength={80}
              value={invoiceNumber}
              onChange={(event) => setInvoiceNumber(event.target.value)}
              required
            />
          </Field>
          <Field label={n.invoiceDate} htmlFor="invoiceDate" required>
            <Input
              id="invoiceDate"
              name="invoiceDate"
              type="date"
              value={invoiceDate}
              onChange={(event) => setInvoiceDate(event.target.value)}
              required
            />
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
            <Textarea
              id="invoiceNotes"
              name="notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
        </div>
      </section>

      <div className="sm:w-60 sm:ml-auto">
        <SubmitButton pendingLabel={t.common.loading} variant="navy">
          {saving ? t.common.loading : n.new}
        </SubmitButton>
      </div>
    </form>
  );
}
