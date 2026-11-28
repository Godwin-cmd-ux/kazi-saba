import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { FlashToast } from "@/components/ui/flash-toast";
import { PrintReportButton, ReportPrintHeader } from "@/components/ui/print-report-button";
import { TaxProfileForm, type TaxProfileValues } from "@/components/finance/tax-workflow-forms";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess, canDo } from "@/lib/hr/access";
import { formatDayTime } from "@/lib/hr/format";
import { monthLabel } from "@/lib/finance/format";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.tax.settingsTitle };
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-[13px] font-medium text-ink">{value || "—"}</dd>
    </div>
  );
}

export default async function CompanyTaxSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const [{ t, locale }, user, query] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["finance.tax.view"]);

  const [profile, withholdingRules] = await Promise.all([
    prisma.companyTaxProfile.findUnique({ where: { id: "company" } }),
    prisma.companyTaxRule.findMany({
      where: { taxType: "WHT" },
      select: { key: true, label: true },
      distinct: ["key"],
      orderBy: { key: "asc" },
    }),
  ]);
  const copy = t.finance.tax;
  const localeKey = locale === "sw" ? "sw-TZ" : "en-GB";
  const configuration = profile?.configuration && typeof profile.configuration === "object" && !Array.isArray(profile.configuration)
    ? profile.configuration as Record<string, unknown>
    : {};
  const text = (value: unknown) => typeof value === "string" ? value : "";
  const number = (value: unknown, fallback = 0) => typeof value === "number" && Number.isFinite(value) ? value : fallback;
  const withholdingClasses = Array.isArray(configuration.withholdingClasses)
    ? configuration.withholdingClasses.filter((value): value is string => typeof value === "string")
    : [];
  const values: TaxProfileValues = {
    legalName: profile?.legalName ?? "",
    tin: profile?.tin ?? "",
    taxYearStartMonth: profile?.taxYearStartMonth ?? 1,
    residence: text(configuration.residence),
    vatRegistration: configuration.vatRegistration === true,
    vatRegistrationNumber: text(configuration.vatRegistrationNumber),
    specialVatEligibilityNotice: text(configuration.specialVatEligibilityNotice),
    specialVatElectronicPayment: configuration.specialVatElectronicPayment === true,
    withholdingClasses,
    payrollHeadcount: number(configuration.payrollHeadcount),
  };
  const canConfigure = canDo(user, "finance.tax.configure");
  const withholdingOptions = withholdingRules.map((rule) => ({ key: rule.key, label: rule.label }));

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPrintHeader
        title={copy.settingsTitle}
        filters={[values.legalName || "—", values.tin || "—"]}
      />
      <div className="print-hidden">
        <PageHeader
          eyebrow={t.finance.eyebrow}
          title={copy.settingsTitle}
          description={copy.settingsBody}
          backHref="/finance/tax"
          backLabel={copy.title}
          actions={<PrintReportButton label={t.common.print} />}
        />
      </div>

      {query.saved === "profile" ? <FlashToast>{copy.saved.profile}</FlashToast> : null}

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{copy.institutionSnapshot}</h2>
        </div>
        <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
          <Detail label={copy.legalName} value={values.legalName} />
          <Detail label={copy.tin} value={values.tin} />
          <Detail label={copy.jurisdiction} value={profile?.jurisdiction ?? "TANZANIA_MAINLAND"} />
          <Detail label={copy.taxYearStartMonth} value={monthLabel(values.taxYearStartMonth, localeKey)} />
          <Detail label={copy.residence} value={values.residence === "MAINLAND_RESIDENT" ? copy.mainlandResident : values.residence === "NON_RESIDENT" ? copy.nonResident : "—"} />
          <Detail label={copy.vatRegistration} value={values.vatRegistration ? copy.active : copy.inactive} />
          <Detail label={copy.vatNumber} value={values.vatRegistrationNumber} />
          <Detail label={copy.specialVatNotice} value={values.specialVatEligibilityNotice} />
          <Detail label={copy.specialVatElectronicPayment} value={values.specialVatElectronicPayment ? copy.active : copy.inactive} />
          <Detail label={copy.payrollHeadcount} value={values.payrollHeadcount} />
          <Detail label={copy.withholdingClasses} value={withholdingOptions.filter((option) => values.withholdingClasses.includes(option.key)).map((option) => option.label).join(", ")} />
          {profile?.updatedAt ? <Detail label={copy.updatedAt} value={formatDayTime(profile.updatedAt, localeKey)} /> : null}
        </dl>
      </section>

      <p className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-[12.5px] leading-5 text-ink">{copy.specialRulesNote}</p>

      {canConfigure ? (
        <div className="print-hidden">
          <TaxProfileForm t={t} locale={locale} profile={values} withholdingOptions={withholdingOptions} />
        </div>
      ) : (
        <p className="card p-5 text-[12.5px] text-muted">{copy.validation.notAllowed}</p>
      )}
    </div>
  );
}
