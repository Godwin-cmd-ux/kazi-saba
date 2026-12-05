"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { createSaleAction, recordSalePaymentAction } from "@/app/(app)/finance/actions";
import type { FinanceActionState } from "@/lib/finance/form-state";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useFinanceAction } from "./use-finance-action";
import { useOfflineSaveNotice } from "@/components/ui/use-offline-notice";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { toDateInput, todayUtc } from "@/lib/hr/format";

const money = (value: number) =>
  new Intl.NumberFormat("en-TZ", { style: "currency", currency: "TZS", maximumFractionDigits: 0 }).format(
    Number.isFinite(value) ? value : 0,
  );

type Line = { key: number; description: string; quantity: string; unitPrice: string; discount: string };

const BLANK_LINE: Omit<Line, "key"> = { description: "", quantity: "", unitPrice: "", discount: "" };

function ErrorAlert({ state }: { state: FinanceActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export function SaleForm({
  t,
  vatRate,
  cancelHref,
}: {
  t: Dictionary;
  vatRate: number;
  cancelHref: string;
}) {
  const router = useRouter();
  const { state, pending, submit } = useFinanceAction(createSaleAction);
  const stayOffline = useOfflineSaveNotice(t.finance.saved.offline);
  const errors = state.fieldErrors ?? {};
  const [taxTreatment, setTaxTreatment] = useState("STANDARD");
  const [lines, setLines] = useState<Line[]>([
    { ...BLANK_LINE, key: 1 },
    { ...BLANK_LINE, key: 2 },
    { ...BLANK_LINE, key: 3 },
  ]);

  const totals = useMemo(() => {
    const subtotal = lines.reduce(
      (sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0),
      0,
    );
    const discount = lines.reduce((sum, line) => sum + (Number(line.discount) || 0), 0);
    const rate = taxTreatment === "STANDARD" ? vatRate : 0;
    const tax = Math.max(0, (subtotal - discount) * rate);
    return { subtotal, discount, tax, total: subtotal - discount + tax };
  }, [lines, taxTreatment, vatRate]);

  const updateLine = (key: number, field: keyof Omit<Line, "key">, value: string) => {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, [field]: value } : line)),
    );
  };

  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          function value(key: string): string {
            const entry = form.get(key);
            return typeof entry === "string" ? entry.trim() : "";
          }
          function column(key: string): string[] {
            return form.getAll(key).map((entry) => (typeof entry === "string" ? entry : ""));
          }
          const descriptions = column("lineDescription");
          const quantities = column("lineQuantity");
          const prices = column("lineUnitPrice");
          const discounts = column("lineDiscount");
          await desktopBridge()!.saveSale({
            saleDate: value("saleDate"),
            customerName: value("customerName"),
            customerPhone: value("customerPhone"),
            taxTreatment,
            notes: value("notes"),
            vatRate,
            lines: descriptions.map((description, index) => ({
              description,
              quantity: quantities[index] ?? "",
              unitPrice: prices[index] ?? "",
              discount: discounts[index] ?? "",
            })),
          });
          if (await stayOffline()) return;
          // The invoice lives only in the local profile until it synchronizes,
          // while the detail page reads the cloud, so return to the register:
          // it renders the local rows and already shows the new invoice.
          router.push("/finance/sales");
        })
      }
      className="space-y-5"
      noValidate
    >
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      <ErrorAlert state={state} />

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={t.finance.sales.saleDate} htmlFor="saleDate" required error={errors.saleDate?.[0]}>
            <Input
              id="saleDate"
              name="saleDate"
              type="date"
              defaultValue={toDateInput(todayUtc())}
              invalid={Boolean(errors.saleDate)}
              required
            />
          </Field>
          <Field
            label={t.finance.sales.customerName}
            htmlFor="customerName"
            required
            error={errors.customerName?.[0]}
          >
            <Input id="customerName" name="customerName" invalid={Boolean(errors.customerName)} required />
          </Field>
          <Field label={t.finance.sales.customerPhone} htmlFor="customerPhone" error={errors.customerPhone?.[0]}>
            <Input id="customerPhone" name="customerPhone" type="tel" />
          </Field>
          <Field label={t.finance.sales.taxTreatment} htmlFor="taxTreatment">
            <Select
              id="taxTreatment"
              name="taxTreatment"
              value={taxTreatment}
              onChange={(event) => setTaxTreatment(event.target.value)}
            >
              {(["STANDARD", "ZERO_RATED", "EXEMPT", "UNSPECIFIED"] as const).map((value) => (
                <option key={value} value={value}>
                  {t.finance.taxTreatments[value]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.finance.sales.linesTitle}</h2>
          <button
            type="button"
            onClick={() => setLines((current) => [...current, { ...BLANK_LINE, key: Date.now() }])}
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            {t.finance.sales.addLine}
          </button>
        </div>
        <div className="space-y-3 p-5 sm:p-6">
          {lines.map((line, index) => (
            <div key={line.key} className="grid gap-3 rounded-lg border border-line bg-canvas/30 p-3 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <Input
                  aria-label={`${t.finance.sales.lineDescription} ${index + 1}`}
                  placeholder={t.finance.sales.lineDescription}
                  name="lineDescription"
                  value={line.description}
                  onChange={(event) => updateLine(line.key, "description", event.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <Input
                  aria-label={`${t.finance.sales.quantity} ${index + 1}`}
                  placeholder={t.finance.sales.quantity}
                  name="lineQuantity"
                  type="number"
                  min="0"
                  step="0.001"
                  inputMode="decimal"
                  value={line.quantity}
                  onChange={(event) => updateLine(line.key, "quantity", event.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <Input
                  aria-label={`${t.finance.sales.unitPrice} ${index + 1}`}
                  placeholder={t.finance.sales.unitPrice}
                  name="lineUnitPrice"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={line.unitPrice}
                  onChange={(event) => updateLine(line.key, "unitPrice", event.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <Input
                  aria-label={`${t.finance.sales.discount} ${index + 1}`}
                  placeholder={t.finance.sales.discount}
                  name="lineDiscount"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={line.discount}
                  onChange={(event) => updateLine(line.key, "discount", event.target.value)}
                />
              </div>
              <div className="flex items-center justify-end sm:col-span-1">
                <button
                  type="button"
                  aria-label={t.finance.sales.removeLine}
                  onClick={() =>
                    setLines((current) =>
                      current.length > 1 ? current.filter((row) => row.key !== line.key) : current,
                    )
                  }
                  className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-1.5 border-t border-line px-5 py-4 text-[13px] sm:px-6">
          <div className="flex items-center justify-between text-muted">
            <span>{t.finance.sales.subtotal}</span>
            <span className="font-semibold tabular-nums text-ink">{money(totals.subtotal)}</span>
          </div>
          <div className="flex items-center justify-between text-muted">
            <span>{t.finance.sales.discount}</span>
            <span className="font-semibold tabular-nums text-ink">−{money(totals.discount)}</span>
          </div>
          <div className="flex items-center justify-between text-muted">
            <span>{t.finance.sales.taxAmount}</span>
            <span className="font-semibold tabular-nums text-ink">{money(totals.tax)}</span>
          </div>
          <div className="flex items-center justify-between border-t border-line pt-2 text-navy">
            <span className="font-semibold">{t.finance.sales.total}</span>
            <span className="text-[15px] font-bold tabular-nums">{money(totals.total)}</span>
          </div>
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <Field label={t.finance.common.notes} htmlFor="notes" error={errors.notes?.[0]}>
          <Textarea id="notes" name="notes" rows={2} />
        </Field>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{t.finance.sales.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function SalePaymentForm({
  t,
  saleId,
  outstanding,
}: {
  t: Dictionary;
  saleId: string;
  outstanding: number;
}) {
  const router = useRouter();
  const { state, pending, submit } = useFinanceAction(recordSalePaymentAction);
  const stayOffline = useOfflineSaveNotice(t.finance.saved.offline);
  const errors = state.fieldErrors ?? {};

  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          function value(key: string): string {
            const entry = form.get(key);
            return typeof entry === "string" ? entry.trim() : "";
          }
          await desktopBridge()!.saveSalePayment({
            saleId,
            amount: Number(value("amount")),
            paidAt: value("paidAt"),
            method: value("method") || "BANK_TRANSFER",
            reference: value("reference") || null,
          });
          if (await stayOffline()) return;
          router.push(`/finance/sales/${saleId}?saved=payment`);
        })
      }
      className="space-y-3"
    >
      <input type="hidden" name="saleId" value={saleId} />
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      <ErrorAlert state={state} />
      <Field
        label={t.finance.sales.recordPayment}
        htmlFor="payment-amount"
        required
        hint={`${t.finance.sales.outstanding}: ${money(outstanding)}`}
        error={errors.amount?.[0]}
      >
        <Input
          id="payment-amount"
          name="amount"
          type="number"
          min="0.01"
          step="0.01"
          inputMode="decimal"
          defaultValue={outstanding > 0 ? outstanding.toFixed(2) : ""}
          invalid={Boolean(errors.amount)}
          required
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.finance.sales.paymentDate} htmlFor="payment-date" required error={errors.paidAt?.[0]}>
          <Input
            id="payment-date"
            name="paidAt"
            type="date"
            defaultValue={toDateInput(todayUtc())}
            required
          />
        </Field>
        <Field label={t.finance.sales.paymentMethod} htmlFor="payment-method">
          <Select id="payment-method" name="method" defaultValue="BANK_TRANSFER">
            {(["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as const).map((method) => (
              <option key={method} value={method}>
                {t.finance.methods[method]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label={t.finance.sales.paymentReference} htmlFor="payment-reference">
        <Input id="payment-reference" name="reference" />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {t.finance.sales.recordPayment}
      </SubmitButton>
    </form>
  );
}
