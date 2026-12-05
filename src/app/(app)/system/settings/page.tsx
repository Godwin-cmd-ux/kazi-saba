import type { Metadata } from "next";
import { CalendarClock, Cloud, Database, ShieldCheck, Workflow } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { FlashToast } from "@/components/ui/flash-toast";
import { Badge } from "@/components/ui/badge";
import { Field, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/auth/submit-button";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { getDictionary } from "@/lib/locale";
import { assertPageAccess } from "@/lib/hr/access";
import { cloudinaryConfig, cloudinaryReady } from "@/lib/system/cloudinary";
import { BACKUP_AUTO_KEY, getSystemSettings } from "@/lib/system/settings";
import { saveOperationsAction, sendTestUploadAction } from "./actions";
import {
  DesktopNeedsConnection,
  DesktopStaleNotice,
} from "@/components/system/desktop-online";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getDictionary();
  return { title: t.system.settings.title };
}

const eatDateTime = (locale: string, value: Date) =>
  new Intl.DateTimeFormat(locale === "sw" ? "sw-TZ" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Dar_es_Salaam",
  }).format(value);

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; tested?: string; error?: string }>;
}) {
  const [{ t, locale }, user, params] = await Promise.all([
    getDictionary(),
    requireUser(),
    searchParams,
  ]);
  assertPageAccess(user, ["settings.manage"]);
  const s = t.system.settings;

  const settings = await getSystemSettings();
  const lastAutomatic = await prisma.backupRecord.findFirst({
    where: { kind: "AUTOMATIC", status: "COMPLETED" },
    orderBy: { startedAt: "desc" },
    select: { seq: true, completedAt: true, storage: true },
  });

  const config = cloudinaryConfig();
  const cloudReady = cloudinaryReady(config);
  const envEnabled = process.env.BACKUPS_AUTO !== "false";
  const automationEnabled = settings[BACKUP_AUTO_KEY] !== "false";
  const schedulerActive = envEnabled && automationEnabled;

  return (
    <div className="mx-auto max-w-[900px] space-y-5">
      <PageHeader
        eyebrow={t.system.eyebrow}
        title={s.title}
        description={s.body}
        backHref="/dashboard"
        backLabel={t.system.back}
      />

      <DesktopStaleNotice message={t.system.staleNotice} />

      {params.saved === "1" ? <FlashToast>{s.saved}</FlashToast> : null}
      {params.tested === "1" ? <FlashToast>{s.testOk}</FlashToast> : null}
      {params.error === "denied" ? <FlashToast tone="error">{s.errors.denied}</FlashToast> : null}
      {params.error === "test" ? <FlashToast tone="error">{s.testFailed}</FlashToast> : null}
      {params.error === "cloud" ? <FlashToast tone="error">{s.cloudinaryMissing}</FlashToast> : null}

      <section className="card">
        <div className="flex items-start gap-3 border-b border-line px-5 py-4 sm:px-6">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-canvas text-muted">
            <Workflow className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <h2 className="text-[13.5px] font-semibold text-navy">{s.operationsTitle}</h2>
            <p className="mt-0.5 text-[12px] text-muted">{s.operationsBody}</p>
          </div>
        </div>
        <DesktopNeedsConnection message={s.offlineNote} className="m-5">
        <form action={saveOperationsAction} className="space-y-4 p-5 sm:p-6">
          <Field label={s.backupAutomation} htmlFor="backup-automation" hint={s.backupAutomationHint}>
            <Select
              id="backup-automation"
              name={BACKUP_AUTO_KEY}
              defaultValue={automationEnabled ? "true" : "false"}
              className="sm:max-w-xs"
            >
              <option value="true">{s.enabled}</option>
              <option value="false">{s.disabled}</option>
            </Select>
          </Field>
          <div className="flex justify-end">
            <div className="w-full sm:w-52">
              <SubmitButton pendingLabel={t.common.loading} variant="navy">
                {s.saveOperations}
              </SubmitButton>
            </div>
          </div>
        </form>
        </DesktopNeedsConnection>
      </section>

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="text-[13.5px] font-semibold text-navy">{s.integrationsTitle}</h2>
          <p className="mt-0.5 text-[12px] text-muted">{s.integrationsBody}</p>
        </div>
        <dl className="divide-y divide-line">
          <div className="flex items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
            <dt className="flex items-center gap-2 text-[13px] font-medium text-ink">
              <Cloud className="h-4 w-4 text-muted" aria-hidden />
              {s.cloudinary}
            </dt>
            <dd className="text-right">
              <Badge tone={cloudReady ? "success" : "danger"} dot>
                {cloudReady ? s.cloudinaryReady : s.cloudinaryMissing}
              </Badge>
              <p className="mt-1 font-mono text-[11px] text-muted">
                {s.cloudName}: {config.cloudName}
              </p>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
            <dt className="flex items-center gap-2 text-[13px] font-medium text-ink">
              <Database className="h-4 w-4 text-muted" aria-hidden />
              {s.database}
            </dt>
            <dd className="text-[12.5px] text-muted">{s.databaseValue}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
            <dt className="flex items-center gap-2 text-[13px] font-medium text-ink">
              <CalendarClock className="h-4 w-4 text-muted" aria-hidden />
              {s.scheduler}
            </dt>
            <dd className="text-right">
              <Badge tone={schedulerActive ? "success" : "neutral"} dot>
                {schedulerActive ? s.schedulerArmed : s.schedulerOff}
              </Badge>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 px-5 py-3.5 sm:px-6">
            <dt className="text-[13px] font-medium text-ink">{s.lastAutomatic}</dt>
            <dd className="text-right text-[12.5px] text-muted">
              {lastAutomatic?.completedAt
                ? `KS-BKP-${String(lastAutomatic.seq).padStart(4, "0")} · ${eatDateTime(
                    locale,
                    lastAutomatic.completedAt,
                  )} · ${lastAutomatic.storage}`
                : s.none}
            </dd>
          </div>
        </dl>
        <div className="flex justify-end border-t border-line px-5 py-3.5 sm:px-6">
          <DesktopNeedsConnection message={s.offlineNote}>
            <form action={sendTestUploadAction}>
              <button
                type="submit"
                disabled={!cloudReady}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-white px-3.5 text-[12.5px] font-semibold text-ink shadow-sm transition-colors hover:border-navy-200 hover:bg-canvas disabled:pointer-events-none disabled:opacity-55"
              >
                <Cloud className="h-3.5 w-3.5" aria-hidden />
                {s.testUpload}
              </button>
            </form>
          </DesktopNeedsConnection>
        </div>
      </section>

      <section className="card">
        <div className="flex items-start gap-3 p-5 sm:p-6">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-canvas text-muted">
            <ShieldCheck className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <h2 className="text-[13.5px] font-semibold text-navy">{s.accessTitle}</h2>
            <p className="mt-1 text-[12.5px] leading-5 text-muted">{s.accessBody}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
