"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { createSaleAction } from "@/app/(app)/gold/actions";
import { initialGoldState, type GoldActionState } from "@/lib/gold/form-state";
import { formatGrams } from "@/lib/gold/format";
import { formatTzs, toDateInput, todayUtc } from "@/lib/hr/format";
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

type VaultOption = { id: string; label: string; available: number };

function parseAmount(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function SaleForm({
  t,
  vaults,
  localeKey,
}: {
  t: Dictionary;
  vaults: VaultOption[];
  localeKey: string;
}) {
  const s = t.gold.sales;
  const router = useRouter();
  const { toast } = useToast();
  const [state, formAction] = useActionState<GoldActionState, FormData>(
    createSaleAction,
    initialGoldState,
  );
  const errors = state.fieldErrors ?? {};
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);
  const [locationId, setLocationId] = useState("");
  const [gross, setGross] = useState("");
  const [purity, setPurity] = useState("");
  const [price, setPrice] = useState("");
  const selected = vaults.find((vault) => vault.id === locationId);

  const grossValue = parseAmount(gross);
  const purityValue = parseAmount(purity);
  const priceValue = parseAmount(price);
  const fine = grossValue > 0 && purityValue > 0 ? grossValue * (purityValue / 100) : 0;
  const total = fine * priceValue;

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
            await bridge.saveGoldSale({
              saleDate: value("saleDate"),
              buyerName: value("buyerName"),
              buyerContact: value("buyerContact"),
              locationId: value("locationId"),
              grossWeight: Number(value("grossWeight")),
              purity: Number(value("purity")),
              unitPriceTzs: Number(value("unitPriceTzs")),
              paymentMethod: value("paymentMethod"),
              paymentReference: value("paymentReference"),
              notes: value("notes"),
            });
            // Offline the sale register cannot be fetched, so confirm the local
            // save in place; the outbox uploads it when the connection returns.
            if (await desktopIsOffline()) {
              toast("success", t.gold.savedOffline);
              element.reset();
              setLocationId("");
              setGross("");
              setPurity("");
              setPrice("");
              return;
            }
            router.push("/gold/sales?created=1");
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
          <Field label={s.date} htmlFor="saleDate" required error={errors.saleDate?.[0]}>
            <Input
              id="saleDate"
              name="saleDate"
              type="date"
              defaultValue={toDateInput(todayUtc())}
              invalid={Boolean(errors.saleDate)}
              required
            />
          </Field>
          <Field label={s.buyer} htmlFor="buyerName" required error={errors.buyerName?.[0]}>
            <Input id="buyerName" name="buyerName" invalid={Boolean(errors.buyerName)} required maxLength={160} />
          </Field>
          <Field label={s.buyerContact} htmlFor="buyerContact" error={errors.buyerContact?.[0]}>
            <Input id="buyerContact" name="buyerContact" maxLength={120} />
          </Field>
          <Field
            label={s.selectLocation}
            htmlFor="locationId"
            required
            error={errors.locationId?.[0]}
            hint={selected ? `${s.available}: ${formatGrams(selected.available, localeKey)} g` : undefined}
          >
            <Select
              id="locationId"
              name="locationId"
              value={locationId}
              onChange={(event) => setLocationId(event.target.value)}
              invalid={Boolean(errors.locationId)}
              required
            >
              <option value="">{t.management.fields.selectOption}</option>
              {vaults.map((vault) => (
                <option key={vault.id} value={vault.id}>
                  {vault.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={s.grossWeight} htmlFor="grossWeight" required error={errors.grossWeight?.[0]}>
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
          <Field label={s.purity} htmlFor="purity" required error={errors.purity?.[0]}>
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
          <Field label={s.unitPrice} htmlFor="unitPriceTzs" required error={errors.unitPriceTzs?.[0]}>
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
          <Field label={s.paymentMethod} htmlFor="paymentMethod" required error={errors.paymentMethod?.[0]}>
            <Select id="paymentMethod" name="paymentMethod" defaultValue="BANK_TRANSFER">
              {(Object.keys(t.gold.paymentMethods) as Array<keyof typeof t.gold.paymentMethods>).map((key) => (
                <option key={key} value={key}>
                  {t.gold.paymentMethods[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={s.paymentReference} htmlFor="paymentReference" error={errors.paymentReference?.[0]}>
            <Input id="paymentReference" name="paymentReference" maxLength={120} />
          </Field>
          <Field label={s.notes} htmlFor="saleNotes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="saleNotes" name="notes" rows={2} maxLength={600} />
          </Field>
        </div>
      </section>

      <section className="card">
        <dl className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{s.fineWeight}</dt>
            <dd className="mt-0.5 text-[15px] font-bold tabular-nums text-navy">{formatGrams(fine, localeKey)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{s.total}</dt>
            <dd className="mt-0.5 text-[15px] font-bold tabular-nums text-orange-700">{formatTzs(total)}</dd>
          </div>
        </dl>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href="/gold/sales" className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{s.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
