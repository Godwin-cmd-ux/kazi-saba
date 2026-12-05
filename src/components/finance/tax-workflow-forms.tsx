"use client";

import { useActionState, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Dictionary } from "@/i18n";
import {
  assessCompanyTaxAction,
  createCompanyTaxRuleAction,
  recordCompanyTaxPaymentAction,
  saveCompanyTaxProfileAction,
} from "@/app/(app)/finance/tax/actions";
import { initialFinanceState, type FinanceActionState } from "@/lib/finance/form-state";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useFinanceAction } from "./use-finance-action";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/auth/submit-button";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { toDateInput, todayUtc } from "@/lib/hr/format";
import { MONTHS, monthLabel } from "@/lib/finance/format";
import { COMPANY_TAX_TYPES, type CompanyTaxType } from "@/lib/finance/tax";
import { useOfflineSaveNotice } from "@/components/ui/use-offline-notice";
import { DesktopNeedsConnection } from "@/components/ui/desktop-online";

function Error({ state }: { state: FinanceActionState }) {
  return state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null;
}

export function TaxAssessmentForm({ t, calculationId }: { t: Dictionary; calculationId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const { state, pending, submit } = useFinanceAction(assessCompanyTaxAction);
  const stayOffline = useOfflineSaveNotice(t.finance.saved.offline);
  const copy = t.finance.tax;
  const errors = state.fieldErrors ?? {};
  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          function value(key: string): string {
            const entry = form.get(key);
            return typeof entry === "string" ? entry.trim() : "";
          }
          await desktopBridge()!.recordTaxAssessment({
            calculationId,
            assessedAmount: Number(value("assessedAmount")),
            assessmentDate: value("assessmentDate"),
            assessmentReference: value("assessmentReference"),
            externalAssessmentConfirmed: form.get("externalAssessmentConfirmed") === "on",
          });
          // The detail page reads the cloud, so offline the save stays here
          // with a confirmation instead of a navigation that cannot load.
          if (await stayOffline()) return;
          router.push(`${pathname}?saved=assessed`);
        })
      }
      className="space-y-4"
      noValidate
    >
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      <input type="hidden" name="calculationId" value={calculationId} />
      <Error state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={copy.assessedAmount} htmlFor="assessedAmount" required error={errors.assessedAmount?.[0]}>
          <Input id="assessedAmount" name="assessedAmount" type="number" min="0" step="0.01" inputMode="decimal" required />
        </Field>
        <Field label={copy.assessmentDate} htmlFor="assessmentDate" required error={errors.assessmentDate?.[0]}>
          <Input id="assessmentDate" name="assessmentDate" type="date" defaultValue={toDateInput(todayUtc())} required />
        </Field>
      </div>
      <Field label={copy.assessmentReference} htmlFor="assessmentReference" required error={errors.assessmentReference?.[0]}>
        <Input id="assessmentReference" name="assessmentReference" maxLength={200} required />
      </Field>
      <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-canvas/50 p-3 text-[12.5px] leading-5">
        <input type="checkbox" name="externalAssessmentConfirmed" className="mt-1 h-4 w-4 rounded border-line text-orange-600" required />
        {copy.externalAssessmentConfirmed}
      </label>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">{copy.recordAssessment}</SubmitButton>
    </form>
  );
}

export function TaxPaymentForm({ t, calculationId, outstanding }: { t: Dictionary; calculationId: string; outstanding: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const { state, pending, submit } = useFinanceAction(recordCompanyTaxPaymentAction);
  const stayOffline = useOfflineSaveNotice(t.finance.saved.offline);
  const copy = t.finance.tax;
  const errors = state.fieldErrors ?? {};
  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          function value(key: string): string {
            const entry = form.get(key);
            return typeof entry === "string" ? entry.trim() : "";
          }
          await desktopBridge()!.recordTaxPayment({
            calculationId,
            paymentAmount: Number(value("paymentAmount")),
            paymentDate: value("paymentDate"),
            paymentReference: value("paymentReference"),
            externalPaymentConfirmed: form.get("externalPaymentConfirmed") === "on",
          });
          if (await stayOffline()) return;
          router.push(`${pathname}?saved=payment`);
        })
      }
      className="space-y-4"
      noValidate
    >
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      <input type="hidden" name="calculationId" value={calculationId} />
      <Error state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={copy.paidAmount} htmlFor="paymentAmount" required error={errors.paymentAmount?.[0]}>
          <Input id="paymentAmount" name="paymentAmount" type="number" min="0.01" max={outstanding} step="0.01" inputMode="decimal" required />
        </Field>
        <Field label={copy.paymentDate} htmlFor="paymentDate" required error={errors.paymentDate?.[0]}>
          <Input id="paymentDate" name="paymentDate" type="date" defaultValue={toDateInput(todayUtc())} required />
        </Field>
      </div>
      <Field label={copy.paymentReference} htmlFor="paymentReference" required error={errors.paymentReference?.[0]}>
        <Input id="paymentReference" name="paymentReference" maxLength={200} required />
      </Field>
      <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-canvas/50 p-3 text-[12.5px] leading-5">
        <input type="checkbox" name="externalPaymentConfirmed" className="mt-1 h-4 w-4 rounded border-line text-orange-600" required />
        {copy.externalPaymentConfirmed}
      </label>
      <SubmitButton pendingLabel={t.common.loading} variant="success">{copy.recordPayment}</SubmitButton>
    </form>
  );
}

export type TaxProfileValues = {
  legalName: string;
  tin: string;
  taxYearStartMonth: number;
  residence: string;
  vatRegistration: boolean;
  vatRegistrationNumber: string;
  specialVatEligibilityNotice: string;
  specialVatElectronicPayment: boolean;
  withholdingClasses: string[];
  payrollHeadcount: number;
};

export function TaxProfileForm({
  t,
  locale,
  profile,
  withholdingOptions,
}: {
  t: Dictionary;
  locale: string;
  profile: TaxProfileValues;
  withholdingOptions: { key: string; label: string }[];
}) {
  const [state, formAction] = useActionState<FinanceActionState, FormData>(saveCompanyTaxProfileAction, initialFinanceState);
  const copy = t.finance.tax;
  const errors = state.fieldErrors ?? {};
  const checkboxClass = "mt-1 h-4 w-4 rounded border-line text-orange-600 focus:ring-orange-600/30";

  return (
    <DesktopNeedsConnection message={t.finance.offlineNote}>
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="jurisdiction" value="TANZANIA_MAINLAND" />
      <Error state={state} />
      <section className="card p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={copy.legalName} htmlFor="legalName" required error={errors.legalName?.[0]}>
            <Input id="legalName" name="legalName" defaultValue={profile.legalName} maxLength={200} required />
          </Field>
          <Field label={copy.tin} htmlFor="tin" required error={errors.tin?.[0]}>
            <Input id="tin" name="tin" defaultValue={profile.tin} maxLength={80} required />
          </Field>
          <Field label={copy.taxYearStartMonth} htmlFor="taxYearStartMonth" required error={errors.taxYearStartMonth?.[0]}>
            <Select id="taxYearStartMonth" name="taxYearStartMonth" defaultValue={String(profile.taxYearStartMonth || 1)} required>
              {MONTHS.map((month) => (
                <option key={month} value={month}>{monthLabel(month, locale === "sw" ? "sw-TZ" : "en-GB")}</option>
              ))}
            </Select>
          </Field>
          <Field label={copy.residence} htmlFor="residence" required error={errors.residence?.[0]}>
            <Select id="residence" name="residence" defaultValue={profile.residence} required>
              <option value="">—</option>
              <option value="MAINLAND_RESIDENT">{copy.mainlandResident}</option>
              <option value="NON_RESIDENT">{copy.nonResident}</option>
            </Select>
          </Field>
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="section-title">{copy.types.VAT}</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-canvas/50 p-3 text-[12.5px] leading-5 sm:col-span-2">
            <input type="checkbox" name="vatRegistration" defaultChecked={profile.vatRegistration} className={checkboxClass} />
            {copy.vatRegistration}
          </label>
          <Field label={copy.vatNumber} htmlFor="vatRegistrationNumber" error={errors.vatRegistrationNumber?.[0]}>
            <Input id="vatRegistrationNumber" name="vatRegistrationNumber" defaultValue={profile.vatRegistrationNumber} maxLength={100} />
          </Field>
          <Field label={copy.specialVatNotice} htmlFor="specialVatEligibilityNotice" error={errors.specialVatEligibilityNotice?.[0]}>
            <Input id="specialVatEligibilityNotice" name="specialVatEligibilityNotice" defaultValue={profile.specialVatEligibilityNotice} maxLength={300} />
          </Field>
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-canvas/50 p-3 text-[12.5px] leading-5 sm:col-span-2">
            <input type="checkbox" name="specialVatElectronicPayment" defaultChecked={profile.specialVatElectronicPayment} className={checkboxClass} />
            {copy.specialVatElectronicPayment}
          </label>
        </div>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="section-title">{copy.types.WHT}</h2>
        <p className="mt-1 text-[12px] text-muted">{copy.withholdingClasses}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {withholdingOptions.map((option) => (
            <label key={option.key} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-canvas/50 p-3 text-[12.5px] leading-5">
              <input type="checkbox" name="withholdingClass" value={option.key} defaultChecked={profile.withholdingClasses.includes(option.key)} className={checkboxClass} />
              <span>{option.label}<span className="mt-0.5 block font-mono text-[10.5px] text-muted">{option.key}</span></span>
            </label>
          ))}
          {withholdingOptions.length === 0 ? <p className="text-[12.5px] text-muted">{copy.noRules}</p> : null}
        </div>
        {errors.withholdingClasses?.[0] ? <p role="alert" className="mt-2 text-hint font-medium text-danger">{errors.withholdingClasses[0]}</p> : null}
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="section-title">{copy.types.SDL}</h2>
        <div className="mt-4 max-w-xs">
          <Field label={copy.payrollHeadcount} htmlFor="payrollHeadcount" required error={errors.payrollHeadcount?.[0]}>
            <Input id="payrollHeadcount" name="payrollHeadcount" type="number" min="0" step="1" defaultValue={profile.payrollHeadcount} required />
          </Field>
        </div>
      </section>

      <SubmitButton pendingLabel={t.common.loading} variant="navy">{copy.saveSettings}</SubmitButton>
    </form>
    </DesktopNeedsConnection>
  );
}

const RULE_BASIS = {
  CIT: "TAXABLE_INCOME",
  VAT: "NET_VAT",
  WHT: "WHT_SERVICE",
  SDL: "GROSS_EMOLUMENTS",
} as const;

export function TaxRuleForm({ t }: { t: Dictionary }) {
  const [state, formAction] = useActionState<FinanceActionState, FormData>(createCompanyTaxRuleAction, initialFinanceState);
  const [taxType, setTaxType] = useState<CompanyTaxType>("CIT");
  const [ruleKey, setRuleKey] = useState("");
  const copy = t.finance.tax;
  const errors = state.fieldErrors ?? {};
  const checkboxClass = "mt-1 h-4 w-4 rounded border-line text-orange-600 focus:ring-orange-600/30";

  return (
    <DesktopNeedsConnection message={t.finance.offlineNote}>
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="basis" value={RULE_BASIS[taxType]} />
      <Error state={state} />
      <section className="card p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={copy.taxType} htmlFor="rule-taxType" required error={errors.taxType?.[0]}>
            <Select id="rule-taxType" name="taxType" value={taxType} onChange={(event) => setTaxType(event.target.value as CompanyTaxType)} required>
              {COMPANY_TAX_TYPES.map((type) => <option key={type} value={type}>{copy.types[type]}</option>)}
            </Select>
          </Field>
          <Field label={copy.ruleKey} htmlFor="rule-key" required error={errors.key?.[0]}>
            <Input id="rule-key" name="key" value={ruleKey} onChange={(event) => setRuleKey(event.target.value)} pattern="[a-z][a-z0-9_]+" maxLength={80} required />
          </Field>
          <Field label={copy.ruleLabel} htmlFor="rule-label" required error={errors.label?.[0]}>
            <Input id="rule-label" name="label" maxLength={200} required />
          </Field>
          <Field label={copy.ratePercent} htmlFor="rule-rate" required error={errors.ratePercent?.[0]}>
            <Input id="rule-rate" name="ratePercent" type="number" min="0" max="100" step="0.000001" inputMode="decimal" required />
          </Field>
          <Field label={copy.effectiveFrom} htmlFor="rule-from" required error={errors.effectiveFrom?.[0]}>
            <Input id="rule-from" name="effectiveFrom" type="date" defaultValue={toDateInput(todayUtc())} required />
          </Field>
          <Field label={copy.effectiveTo} htmlFor="rule-to" error={errors.effectiveTo?.[0]}>
            <Input id="rule-to" name="effectiveTo" type="date" />
          </Field>
          <Field label={copy.threshold} htmlFor="rule-threshold" error={errors.threshold?.[0]}>
            <Input id="rule-threshold" name="threshold" type="number" min="0" step="0.01" inputMode="decimal" />
          </Field>
          <Field label={copy.basis} htmlFor="rule-basis">
            <Input id="rule-basis" value={RULE_BASIS[taxType]} readOnly disabled />
          </Field>
        </div>
      </section>

      {taxType === "CIT" ? (
        <section className="card space-y-4 p-5 sm:p-6">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-canvas/50 p-3 text-[12.5px] leading-5">
            <input type="checkbox" name="miningLossFloor" className={checkboxClass} />
            {copy.miningLossFloor}
          </label>
          <Field label={copy.miningFloorPercent} htmlFor="miningLossFloorPercent">
            <Input id="miningLossFloorPercent" name="miningLossFloorPercent" type="number" min="0" max="100" step="0.01" defaultValue="30" />
          </Field>
        </section>
      ) : null}

      {taxType === "VAT" && ruleKey === "vat_special_16" ? (
        <section className="card p-5 text-[12.5px] leading-5 text-muted sm:p-6">
          {copy.discountRuleGuidance}
        </section>
      ) : null}

      {taxType === "WHT" ? (
        <section className="card space-y-4 p-5 sm:p-6">
          <Field label={copy.expectedResidence} htmlFor="expectedResidence" required error={errors.expectedResidence?.[0]}>
            <Select id="expectedResidence" name="expectedResidence" defaultValue="RESIDENT" required>
              <option value="RESIDENT">{copy.mainlandResident}</option>
              <option value="NON_RESIDENT">{copy.nonResident}</option>
            </Select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-canvas/50 p-3 text-[12.5px] leading-5">
              <input type="checkbox" name="final" defaultChecked className={checkboxClass} />
              {copy.whtFinal}
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-canvas/50 p-3 text-[12.5px] leading-5">
              <input type="checkbox" name="creditable" className={checkboxClass} />
              {copy.whtCreditable}
            </label>
          </div>
        </section>
      ) : null}

      {taxType === "SDL" ? (
        <section className="card p-5 sm:p-6">
          <Field label={copy.minimumEmployees} htmlFor="minimumEmployees" required error={errors.minimumEmployees?.[0]}>
            <Input id="minimumEmployees" name="minimumEmployees" type="number" min="0" step="1" defaultValue="10" required />
          </Field>
        </section>
      ) : null}

      <section className="card p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={copy.sourceTitle} htmlFor="rule-source-title" required error={errors.sourceTitle?.[0]}>
            <Input id="rule-source-title" name="sourceTitle" maxLength={200} required />
          </Field>
          <Field label={copy.sourceUrl} htmlFor="rule-source-url" required error={errors.sourceUrl?.[0]}>
            <Input id="rule-source-url" name="sourceUrl" type="url" maxLength={1000} required />
          </Field>
          <Field label={copy.ruleNotes} htmlFor="rule-notes" className="sm:col-span-2" error={errors.notes?.[0]}>
            <Textarea id="rule-notes" name="notes" rows={3} maxLength={2000} />
          </Field>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-canvas/50 p-3 text-[12.5px] leading-5">
            <input type="checkbox" name="isActive" defaultChecked className={checkboxClass} />
            {copy.active}
          </label>
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line bg-canvas/50 p-3 text-[12.5px] leading-5">
            <input type="checkbox" name="closePrevious" className={checkboxClass} />
            {copy.closePrevious}
          </label>
        </div>
      </section>

      <SubmitButton pendingLabel={t.common.loading} variant="navy">{copy.createRule}</SubmitButton>
    </form>
    </DesktopNeedsConnection>
  );
}
