import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { PayrollGenerateForm } from "@/components/finance/payroll-forms";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.finance.payroll.newTitle };
}

export default async function NewPayrollPage() {
  const [{ t, locale }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["finance.payroll.create"]);

  return (
    <div className="mx-auto max-w-[860px] space-y-5">
      <PageHeader
        eyebrow={t.finance.eyebrow}
        title={t.finance.payroll.newTitle}
        description={t.finance.payroll.newBody}
        backHref="/finance/payroll"
        backLabel={t.finance.payroll.title}
      />
      <PayrollGenerateForm
        t={t}
        localeKey={locale === "sw" ? "sw-TZ" : "en-GB"}
        cancelHref="/finance/payroll"
      />
    </div>
  );
}
