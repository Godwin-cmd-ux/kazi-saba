"use client";

import Link from "next/link";
import { useState } from "react";
import { useActionState } from "react";
import { ExternalLink, TriangleAlert } from "lucide-react";
import type { Dictionary } from "@/i18n";
import { createCompanyTaxCalculationAction } from "@/app/(app)/finance/tax/actions";
import { initialFinanceState, type FinanceActionState } from "@/lib/finance/form-state";
import {
  COMPANY_TAX_CHECK_KEYS,
  COMPANY_TAX_INPUT_KEYS,
  COMPANY_TAX_TEXT_KEYS,
  COMPANY_TAX_TYPES,
  type CompanyTaxType,
} from "@/lib/finance/tax";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";
import { useToast } from "@/components/ui/toast";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { useDesktopOffline } from "@/lib/desktop/use-desktop-offline";

export type TaxRuleOption = {
  key: string;
  label: string;
  rate: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  sourceTitle: string;
  sourceUrl: string;
  notes: string | null;
  configuration: Record<string, unknown>;
  missing: string[];
};

type TaxCopy = Dictionary["finance"]["tax"] & {
  finance: Dictionary["finance"];
  common: Dictionary["common"];
};

function Confirmation({
  name,
  label,
  defaultChecked = false,
}: {
  name: string;
  label: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-canvas/50 p-3 text-[12.5px] leading-5 text-ink">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-1 h-4 w-4 rounded border-line text-orange-600 focus:ring-orange-600/30" />
      <span>{label}</span>
    </label>
  );
}

function AmountField({ name, label, hint }: { name: string; label: string; hint?: string }) {
  return (
    <Field label={label} htmlFor={name} required hint={hint}>
      <Input id={name} name={name} type="number" min="0" step="0.01" inputMode="decimal" required />
    </Field>
  );
}

function SignedField({ t, name, label }: { t: TaxCopy; name: string; label: string }) {
  return (
    <Field label={label} htmlFor={name} hint={t.finance.common.none}>
      <Input id={name} name={name} type="number" step="0.01" inputMode="decimal" defaultValue="0" />
    </Field>
  );
}

/**
 * The same shape the server action builds from the form, so the desktop values
 * exactly what a connected save would have valued.
 */
function calculationInputs(form: FormData): Record<string, unknown> {
  const inputs: Record<string, unknown> = {
    periodStart: String(form.get("periodStart") ?? ""),
    periodEnd: String(form.get("periodEnd") ?? ""),
    salesIncludeVat: form.get("salesIncludeVat") === "on",
  };
  for (const key of COMPANY_TAX_INPUT_KEYS) {
    const value = form.get(key);
    if (value === null || value === "") continue;
    const parsed = Number(value);
    if (Number.isFinite(parsed)) inputs[key] = parsed;
  }
  for (const key of COMPANY_TAX_CHECK_KEYS) inputs[key] = form.get(key) === "on";
  for (const key of COMPANY_TAX_TEXT_KEYS) inputs[key] = String(form.get(key) ?? "");
  return inputs;
}

function CalculationPanel({
  t,
  taxType,
  rules,
  periodStart,
  periodEnd,
}: {
  t: TaxCopy;
  taxType: CompanyTaxType;
  rules: TaxRuleOption[];
  periodStart: string;
  periodEnd: string;
}) {
  const [state, formAction] = useActionState<FinanceActionState, FormData>(createCompanyTaxCalculationAction, initialFinanceState);
  const offline = useDesktopOffline();
  const { toast } = useToast();
  const bridge = desktopBridge();
  // Clients installed before the offline estimate existed have no method here
  // and keep the needs-connection note below instead of a submit that cannot work.
  const canQueue = typeof bridge?.createCompanyTaxCalculation === "function";
  const [localError, setLocalError] = useState<string | null>(null);
  const [localPending, setLocalPending] = useState(false);
  const [ruleKey, setRuleKey] = useState(rules[0]?.key ?? "");
  const selected = rules.find((rule) => rule.key === ruleKey) ?? rules[0];
  const errors = state.fieldErrors ?? {};
  const blocked = !selected || selected.missing.length > 0;
  const allowsMiningFloor = selected?.configuration.allowsMiningLossFloor === true;
  const discountSupply = selected?.key === "vat_special_16";

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const form = event.currentTarget;
    const mightBeOffline = offline || (typeof navigator !== "undefined" && navigator.onLine === false);
    if (!canQueue || !mightBeOffline) return; // Connected: the server action values and posts it.
    event.preventDefault();
    const data = new FormData(form);
    void (async () => {
      if (!(await desktopIsOffline())) {
        formAction(data);
        return;
      }
      setLocalError(null);
      setLocalPending(true);
      try {
        await bridge.createCompanyTaxCalculation!({
          taxType,
          ruleKey: String(data.get("ruleKey") ?? ""),
          periodStart: String(data.get("periodStart") ?? ""),
          periodEnd: String(data.get("periodEnd") ?? ""),
          notes: String(data.get("notes") ?? ""),
          inputs: calculationInputs(data),
        });
        toast("success", t.finance.saved.offline);
      } catch (error) {
        setLocalError(error instanceof Error ? error.message : t.finance.offlineNote);
      } finally {
        setLocalPending(false);
      }
    })();
  };

  return (
    <form action={formAction} onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="taxType" value={taxType} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {localError ? <ActionErrorToast message={localError} /> : null}

      {selected?.missing.length ? (
        <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-[12.5px] text-ink">
          <p className="flex items-center gap-2 font-semibold text-[#8a6114]">
            <TriangleAlert className="h-4 w-4" aria-hidden /> {t.configurationWarnings}
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
            {selected.missing.map((key) => (
              <li key={key}>{key.startsWith("withholdingClass:") ? `${t.missingFields.withholdingClasses} (${key.split(":")[1]})` : t.missingFields[key as keyof typeof t.missingFields] ?? key}</li>
            ))}
          </ul>
          <Link href="/finance/tax/settings" className="mt-2 inline-block font-semibold text-orange-700 hover:underline">{t.settings}</Link>
        </div>
      ) : selected ? (
        <p className="rounded-lg border border-success/20 bg-success/5 p-3 text-[12.5px] text-success">{t.configurationComplete}</p>
      ) : null}

      <section className="card p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.selectRule} htmlFor={`${taxType}-rule`} required error={errors.ruleKey?.[0]}>
            <Select id={`${taxType}-rule`} name="ruleKey" value={ruleKey} onChange={(event) => setRuleKey(event.target.value)} disabled={!rules.length} required>
              {!rules.length ? <option value="">{t.noRules}</option> : null}
              {rules.map((rule) => (
                <option key={rule.key} value={rule.key}>{rule.label} · {(rule.rate * 100).toLocaleString("en-GB")}% · {rule.effectiveFrom}</option>
              ))}
            </Select>
          </Field>
          <Field label={t.periodStart} htmlFor={`${taxType}-start`} required error={errors.periodStart?.[0]}>
            <Input id={`${taxType}-start`} name="periodStart" type="date" defaultValue={periodStart} required />
          </Field>
          <Field label={t.periodEnd} htmlFor={`${taxType}-end`} required error={errors.periodEnd?.[0]}>
            <Input id={`${taxType}-end`} name="periodEnd" type="date" defaultValue={periodEnd} required />
          </Field>
          <Field label={t.ruleKey} htmlFor={`${taxType}-rule-key`}>
            <Input id={`${taxType}-rule-key`} value={selected?.key ?? ""} readOnly disabled />
          </Field>
        </div>

        {selected ? (
          <div className="mt-5 rounded-lg bg-canvas p-4 text-[12px] text-muted">
            <p className="font-semibold text-navy">{selected.label} · {(selected.rate * 100).toLocaleString("en-GB")}%</p>
            <p className="mt-1">{selected.effectiveFrom} — {selected.effectiveTo ?? "open"} · {selected.notes}</p>
            <a href={selected.sourceUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-semibold text-orange-700 hover:underline">
              {selected.sourceTitle} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </a>
          </div>
        ) : null}
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="section-title">{t.types[taxType]}</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {taxType === "CIT" ? (
            <>
              <AmountField name="totalIncome" label={t.totalIncome} hint={t.incomeClassificationConfirmed} />
              <AmountField name="deductibleExpenses" label={t.deductibleExpenses} />
              <AmountField name="capitalAllowances" label={t.capitalAllowances} />
              <AmountField name="nonDeductibleAddbacks" label={t.nonDeductibleAddbacks} />
              <SignedField t={t} name="otherAdjustments" label={t.otherAdjustments} />
              <AmountField name="eligibleLossesBroughtForward" label={t.eligibleLosses} />
              <AmountField name="eligibleTaxCredits" label={t.eligibleCredits} />
              <Field label={t.lossReliefRegime} htmlFor="lossReliefRegime" required>
                <Select id="lossReliefRegime" name="lossReliefRegime" defaultValue="GENERAL">
                  <option value="GENERAL">{t.generalLossRelief}</option>
                  {allowsMiningFloor ? <option value="MINING_30_PERCENT_FLOOR">{t.miningLossRelief}</option> : null}
                </Select>
              </Field>
              <div className="space-y-3 sm:col-span-2">
                <Confirmation name="incomeClassificationConfirmed" label={t.incomeClassificationConfirmed} />
                <Confirmation name="lossEligibilityConfirmed" label={t.lossEligibilityConfirmed} />
                {allowsMiningFloor ? <Confirmation name="miningLossReliefEligibilityConfirmed" label={t.miningEligibilityConfirmed} /> : null}
              </div>
            </>
          ) : null}

          {taxType === "VAT" ? (
            <>
              <AmountField
                name="salesAmount"
                label={discountSupply ? t.discountEligibleSales : t.salesAmount}
                hint={discountSupply ? t.discountEligibleSalesHint : undefined}
              />
              <label className="flex cursor-pointer items-center gap-2 self-end rounded-lg border border-line p-3 text-[12.5px]">
                <input type="checkbox" name="salesIncludeVat" className="h-4 w-4 rounded border-line text-orange-600" />
                {t.salesIncludeVat}
              </label>
              <AmountField name="allowableInputTaxCredits" label={t.inputTax} />
              <AmountField name="otherOutputTax" label={t.otherOutputTax} />
              <SignedField t={t} name="otherVatAdjustments" label={t.vatAdjustments} />
              <AmountField name="withheldOutputTax" label={t.withheldOutputTax} />
              {discountSupply ? (
                <div className="sm:col-span-2">
                  <Confirmation name="discountSupplyConfirmed" label={t.discountSupplyConfirmed} />
                </div>
              ) : null}
              <div className="sm:col-span-2">
                <Confirmation name="withheldCertificateConfirmed" label={t.withheldCertificateConfirmed} />
              </div>
            </>
          ) : null}

          {taxType === "WHT" ? (
            <>
              <AmountField name="grossPayment" label={t.grossPayment} />
              <AmountField name="exemptPortion" label={t.exemptPortion} />
              <Field label={t.recipientResidence} htmlFor="recipientResidence" required>
                <Select id="recipientResidence" name="recipientResidence" defaultValue={selected?.key.includes("nonresident") ? "NON_RESIDENT" : "RESIDENT"}>
                  <option value="RESIDENT">{t.mainlandResident}</option>
                  <option value="NON_RESIDENT">{t.nonResident}</option>
                </Select>
              </Field>
              <Field label={t.paymentCategory} htmlFor="paymentCategory" required>
                <Select id="paymentCategory" name="paymentCategory" defaultValue="PROFESSIONAL_INDEPENDENT_SERVICES">
                  <option value="PROFESSIONAL_INDEPENDENT_SERVICES">{t.professionalServices}</option>
                </Select>
              </Field>
              <div className="space-y-3 sm:col-span-2">
                <Confirmation name="withholdingClassConfirmed" label={t.withholdingClassConfirmed} />
                <Confirmation name="treatyReliefChecked" label={t.treatyReliefChecked} />
              </div>
            </>
          ) : null}

          {taxType === "SDL" ? (
            <>
              <AmountField name="grossEmoluments" label={t.grossEmoluments} />
              <Field label={t.payrollHeadcount} htmlFor="sdl-headcount">
                <Input id="sdl-headcount" value={String(selected?.configuration.payrollHeadcount ?? "")} readOnly disabled />
              </Field>
              <div className="sm:col-span-2">
                <Confirmation name="grossEmolumentsConfirmed" label={t.grossEmolumentsConfirmed} />
              </div>
            </>
          ) : null}

          <Field label={t.finance.common.notes} htmlFor={`${taxType}-notes`} className="sm:col-span-2" error={errors.notes?.[0]}>
            <Textarea id={`${taxType}-notes`} name="notes" rows={2} maxLength={2000} />
          </Field>
        </div>
      </section>

      <div className="rounded-xl border border-navy-100 bg-navy-50/50 p-4 text-[12.5px] text-muted">{t.noFiling}</div>
      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href="/finance/tax" className={buttonClasses({ variant: "secondary" })}>{t.finance.common.view}</Link>
        {offline && !canQueue ? (
          // Older clients have no local tax engine. Say so rather than offering a
          // submit that cannot reach the head office.
          <p className="max-w-md rounded-lg border border-warning/30 bg-warning/10 p-3 text-[12px] leading-5 text-ink">
            {t.finance.offlineNote}
          </p>
        ) : (
          <fieldset disabled={blocked || localPending} className="min-w-0 sm:w-64">
            <SubmitButton pendingLabel={t.common.loading}>{t.createEstimate}</SubmitButton>
          </fieldset>
        )}
      </div>
    </form>
  );
}

export function TaxCalculationForm({
  t,
  rules,
  periods,
}: {
  t: Dictionary;
  rules: Record<CompanyTaxType, TaxRuleOption[]>;
  periods: Record<CompanyTaxType, { start: string; end: string }>;
}) {
  const [taxType, setTaxType] = useState<CompanyTaxType>("CIT");
  const tax = t.finance.tax;
  return (
    <div className="space-y-5">
      <div className="flex gap-2 overflow-x-auto pb-1 print-hidden" role="tablist" aria-label={tax.taxType}>
        {COMPANY_TAX_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            role="tab"
            aria-selected={taxType === type}
            onClick={() => setTaxType(type)}
            className={buttonClasses({ variant: taxType === type ? "navy" : "secondary", className: "shrink-0" })}
          >
            {tax.types[type]}
          </button>
        ))}
      </div>
      <CalculationPanel key={taxType} t={{ ...tax, finance: t.finance, common: t.common }} taxType={taxType} rules={rules[taxType]} periodStart={periods[taxType].start} periodEnd={periods[taxType].end} />
    </div>
  );
}
