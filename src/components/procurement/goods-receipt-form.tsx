"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { createGoodsReceiptAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import { toDateInput, todayUtc } from "@/lib/hr/format";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { purchaseOrderNumber } from "@/lib/procurement/format";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";

type PoLine = { id: string; description: string; ordered: number; remaining: number };
type Po = { id: string; label: string; lines: PoLine[] };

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

/** Approved, cleared orders with quantities still outstanding, from SQLite. */
async function localPurchaseOrders(
  bridge: NonNullable<ReturnType<typeof desktopBridge>>,
): Promise<Po[]> {
  const [orders, orderLines, receipts, receiptLines, clearances, suppliers] = await Promise.all([
    bridge.listRecords({ resource: "PurchaseOrder", limit: 2000 }),
    bridge.listRecords({ resource: "PurchaseOrderLine", limit: 20000 }),
    bridge.listRecords({ resource: "GoodsReceipt", limit: 20000 }),
    bridge.listRecords({ resource: "GoodsReceiptLine", limit: 20000 }),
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
  const received = new Map<string, number>();
  for (const line of receiptLines) {
    if (!postedIds.has(asString(line.receiptId))) continue;
    const poLineId = asString(line.poLineId);
    received.set(poLineId, (received.get(poLineId) ?? 0) + Number(line.quantity ?? 0));
  }
  const supplierNames = new Map(suppliers.map((row) => [asString(row.id), asString(row.name)]));
  return orders
    .filter((order) => asString(order.status) === "APPROVED" && cleared.has(asString(order.id)))
    .map((order) => {
      const id = asString(order.id);
      const orderDate = order.orderDate instanceof Date
        ? order.orderDate
        : new Date(asString(order.orderDate));
      return {
        id,
        label: `${
          typeof order.seq === "number" ? purchaseOrderNumber(order.seq, orderDate) : "—"
        } · ${supplierNames.get(asString(order.supplierId)) ?? "—"}`,
        lines: orderLines
          .filter((line) => asString(line.poId) === id)
          .map((line) => {
            const ordered = Number(line.quantity ?? 0);
            return {
              id: asString(line.id),
              description: asString(line.description),
              ordered,
              remaining: round2(ordered - (received.get(asString(line.id)) ?? 0)),
            };
          })
          .filter((line) => line.remaining > 0),
      };
    })
    .filter((order) => order.lines.length > 0);
}

export function GoodsReceiptForm({ t, purchaseOrders }: { t: Dictionary; purchaseOrders: Po[] }) {
  const r = t.procurement.receipts;
  const router = useRouter();
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    createGoodsReceiptAction,
    initialProcState,
  );
  const [options, setOptions] = useState<Po[]>(purchaseOrders);
  const [poId, setPoId] = useState("");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [receivedAt, setReceivedAt] = useState(toDateInput(todayUtc()));
  const [deliveryNoteRef, setDeliveryNoteRef] = useState("");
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
        const local = await localPurchaseOrders(bridge);
        if (cancelled) return;
        setOptions(local);
      } catch {
        // Fall back to the server-rendered options.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const { toast } = useToast();

  const setQuantity = (lineId: string, value: string) => {
    setQuantities((prev) => ({ ...prev, [lineId]: value }));
  };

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
            const created = await bridge.saveGoodsReceipt({
              poId,
              receivedAt,
              deliveryNoteRef,
              notes,
              lines: Object.entries(quantities)
                .map(([poLineId, quantity]) => ({ poLineId, quantity: Number(quantity) }))
                .filter((line) => Number.isFinite(line.quantity) && line.quantity > 0),
            });
            // Offline the receipt file cannot be fetched, so confirm the local
            // save in place; the outbox uploads it when the connection returns.
            if (await desktopIsOffline()) {
              toast("success", t.procurement.savedOffline);
              return;
            }
            router.push(`/procurement/receipts/${created.id}`);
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
              {options.map((po) => (
                <option key={po.id} value={po.id}>
                  {po.label}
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
              onChange={(event) => setReceivedAt(event.target.value)}
              required
            />
          </Field>
          <Field label={r.deliveryNote} htmlFor="deliveryNoteRef">
            <Input
              id="deliveryNoteRef"
              name="deliveryNoteRef"
              maxLength={80}
              value={deliveryNoteRef}
              onChange={(event) => setDeliveryNoteRef(event.target.value)}
            />
          </Field>
          <Field label={r.notes} htmlFor="receiptNotes" className="sm:col-span-2">
            <Textarea
              id="receiptNotes"
              name="notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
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
          {saving ? t.common.loading : r.new}
        </SubmitButton>
      </div>
    </form>
  );
}
