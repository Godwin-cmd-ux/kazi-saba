import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { MachineForm } from "@/components/engineering/machine-form";
import { requireUser } from "@/lib/auth/session";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.engineering.machines.newTitle };
}

export default async function NewMachinePage() {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  assertPageAccess(user, ["engineering.machinery.create"]);

  return (
    <div className="mx-auto max-w-[860px] space-y-5">
      <PageHeader
        eyebrow={t.engineering.eyebrow}
        title={t.engineering.machines.newTitle}
        description={t.engineering.machines.newBody}
        backHref="/engineering/machinery"
        backLabel={t.engineering.machines.backToList}
      />
      <MachineForm t={t} cancelHref="/engineering/machinery" />
    </div>
  );
}
