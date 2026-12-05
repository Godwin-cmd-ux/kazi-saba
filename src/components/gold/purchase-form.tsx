"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { createPurchaseAction } from "@/app/(app)/gold/actions";
import { initialGoldState, type GoldActionState } from "@/lib/gold/form-state";
import { formatGrams } from "@/lib/gold/format";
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

type KycOption = { id: string; label: string };

function parseAmount(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function PurchaseForm({
  t,
  kycs,
  localeKey,
  defaultKycId,
}: {
  t: Dictionary;
  kycs: KycOption[];
  localeKey: string;
  defaultKycId?: string;
}) {
  const p = t.gold.purchases;
  const router = useRouter();
  const { toast } = useToast();
  const [state, formAction] = useActionState<GoldActionState, FormData>(
    createPurchaseAction,
    initialGoldState,
  );
  const errors = state.fieldErrors ?? {};
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);
  const [gross, setGross] = useState("");
  const [purity, setPurity] = useState("");
  const [price, setPrice] = useState("");
  const [deductions, setDeductions] = useState("");

  const grossValue = parseAmount(gross);
  const purityValue = parseAmount(purity);
  const priceValue = parseAmount(price);
  const deductionValue = parseAmount(deductions);
  const fine = grossValue > 0 && purityValue > 0 ? grossValue * (purityValue / 100) : 0;
  const total = fine * priceValue;
  const net = Math.max(0, total - deductionValue);

  return (
    <form
      action={formAction}
      className="space-y-5"
      noValidate
      onSubmit={(event) => {
        const bridge = desktopBridge();
        if (!bridge) return;
        event.preventDefault();
        const element = event.currentTarget;
        const data = new FormData(element);
        const value = (key: string) => {
          const entry = data.get(key);
          return typeof entry === "string" ? entry : "";
        };
        void (async () => {
          try {
            await bridge.saveGoldPurchase({
              purchaseDate: value("purchaseDate"),
              kycId: value("kycId"),
              grossWeight: Number(value("grossWeight")),
              purity: Number(value("purity")),
              unitPriceTzs: Number(value("unitPriceTzs")),
              deductions: value("deductions") ? Number(value("deductions")) : 0,
              paymentMethod: value("paymentMethod"),
              paymentReference: value("paymentReference"),
              notes: value("notes"),
            });
            // Offline the purchase register cannot be fetched, so confirm the
            // local save in place; the outbox uploads it when the connection returns.
            if (await desktopIsOffline()) {
              toast("success", t.gold.savedOffline);
              element.reset();
              setGross("");
              setPurity("");
              setPrice("");
              setDeductions("");
              return;
            }
            router.push("/gold/purchases?created=1");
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
          <Field label={p.date} htmlFor="purchaseDate" required error={errors.purchaseDate?.[0]}>
            <Input
              id="purchaseDate"
              name="purchaseDate"
              type="date"
              defaultValue={toDateInput(todayUtc())}
              invalid={Boolean(errors.purchaseDate)}
              required
            />
          </Field>
          <Field
            label={p.selectKyc}
            htmlFor="kycId"
            required
            hint={p.selectKycHint}
            error={errors.kycId?.[0]}
          >
            <Select id="kycId" name="kycId" defaultValue={defaultKycId ?? ""} invalid={Boolean(errors.kycId)} required>
              <option value="">{t.management.fields.selectOption}</option>
              {kycs.map((kyc) => (
                <option key={kyc.id} value={kyc.id}>
                  {kyc.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={p.grossWeight} htmlFor="grossWeight" required error={errors.grossWeight?.[0]}>
            <Input
              id="grossWeight"
              name="grossWeight"
              type="number"
              step="0.0001"
              min="0"
              inputMode="decimal"
              value={gross}
              onChange={(event) => setGross(event.target.value)}
              invalid={Boolean(errors.grossWeight)}
              required
            />
          </Field>
          <Field label={p.purity} htmlFor="purity" required hint={p.purityHint} error={errors.purity?.[0]}>
            <Input
              id="purity"
              name="purity"
              type="number"
              step="0.01"
              min="1"
              max="100"
              inputMode="decimal"
              value={purity}
              onChange={(event) => setPurity(event.target.value)}
              invalid={Boolean(errors.purity)}
              required
            />
          </Field>
          <Field label={p.unitPrice} htmlFor="unitPriceTzs" required error={errors.unitPriceTzs?.[0]}>
            <Input
              id="unitPriceTzs"
              name="unitPriceTzs"
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              invalid={Boolean(errors.unitPriceTzs)}
              required
            />
          </Field>
          <Field label={p.deductions} htmlFor="deductions" error={errors.deductions?.[0]}>
            <Input
              id="deductions"
              name="deductions"
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              value={deductions}
              onChange={(event) => setDeductions(event.target.value)}
              invalid={Boolean(errors.deductions)}
            />
          </Field>
          <Field label={p.paymentMethod} htmlFor="paymentMethod" required error={errors.paymentMethod?.[0]}>
            <Select id="paymentMethod" name="paymentMethod" defaultValue="BANK_TRANSFER">
              {(Object.keys(t.gold.paymentMethods) as Array<keyof typeof t.gold.paymentMethods>).map((key) => (
                <option key={key} value={key}>
                  {t.gold.paymentMethods[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={p.paymentReference} htmlFor="paymentReference" error={errors.paymentReference?.[0]}>
            <Input id="paymentReference" name="paymentReference" maxLength={120} />
          </Field>
          <Field label={p.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={2} maxLength={600} />
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{p.computationTitle}</h2>
          <p className="mt-0.5 text-[11.5px] text-muted">{p.computationBody}</p>
        </div>
        <dl className="grid gap-4 p-5 sm:grid-cols-3 sm:p-6">
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{p.fineWeight}</dt>
            <dd className="mt-0.5 text-[15px] font-bold tabular-nums text-navy">{formatGrams(fine, localeKey)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{p.grossValue}</dt>
            <dd className="mt-0.5 text-[15px] font-bold tabular-nums text-navy">{formatTzs(total)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{p.netPayable}</dt>
            <dd className="mt-0.5 text-[15px] font-bold tabular-nums text-orange-700">{formatTzs(net)}</dd>
          </div>
        </dl>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href="/gold/purchases" className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{p.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
