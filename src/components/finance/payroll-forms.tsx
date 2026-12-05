"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  generatePayrollAction,
  postPayrollAction,
  recalculatePayrollAction,
  submitPayrollAction,
} from "@/app/(app)/finance/actions";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { MONTHS, monthLabel } from "@/lib/finance/format";
import { todayUtc } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useFinanceAction } from "./use-finance-action";
import { useOfflineSaveNotice } from "@/components/ui/use-offline-notice";

export function PayrollGenerateForm({
  t,
  localeKey,
  cancelHref,
}: {
  t: Dictionary;
  localeKey: string;
  cancelHref: string;
}) {
  const router = useRouter();
  const { state, pending, submit } = useFinanceAction(generatePayrollAction);
  const stayOffline = useOfflineSaveNotice(t.finance.saved.offline);
  const errors = state.fieldErrors ?? {};
  const now = todayUtc();

  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          function value(key: string): string {
            const entry = form.get(key);
            return typeof entry === "string" ? entry.trim() : "";
          }
          await desktopBridge()!.generatePayrollRun({
            year: Number(value("year")),
            month: Number(value("month")),
            notes: value("notes"),
          });
          if (await stayOffline()) return;
          // The run exists only in the local profile until it synchronizes,
          // while the run page reads the cloud, so return to the register: it
          // renders the local runs and already lists the new period.
          router.push("/finance/payroll");
        })
      }
      className="space-y-5"
      noValidate
    >
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={t.finance.payroll.year} htmlFor="payroll-year" required error={errors.year?.[0]}>
            <Input
              id="payroll-year"
              name="year"
              type="number"
              min="2000"
              max="2100"
              step="1"
              defaultValue={String(now.getUTCFullYear())}
              required
            />
          </Field>
          <Field label={t.finance.payroll.month} htmlFor="payroll-month" required error={errors.month?.[0]}>
            <Select id="payroll-month" name="month" defaultValue={String(now.getUTCMonth() + 1)}>
              {MONTHS.map((month) => (
                <option key={month} value={String(month)}>
                  {monthLabel(month, localeKey)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.finance.common.notes} htmlFor="payroll-notes" className="sm:col-span-2">
            <Textarea id="payroll-notes" name="notes" rows={2} />
          </Field>
        </div>
      </section>
      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{t.finance.payroll.generate}</SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function PayrollWorkflow({
  t,
  runId,
  status,
  canSubmit,
  canPost,
}: {
  t: Dictionary;
  runId: string;
  status: string;
  canSubmit: boolean;
  canPost: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const recalc = useFinanceAction(recalculatePayrollAction);
  const submit = useFinanceAction(submitPayrollAction);
  const post = useFinanceAction(postPayrollAction);
  const stayOffline = useOfflineSaveNotice(t.finance.saved.offline);

  return (
    <div className="space-y-4">
      {status === "DRAFT" && canSubmit ? (
        <>
          <form
            onSubmit={(event) =>
              void recalc.submit(event, async () => {
                await desktopBridge()!.recalculatePayrollRun({ runId });
                if (await stayOffline()) return;
                router.push(`${pathname}?saved=recalculated`);
              })
            }
          >
            <input type="hidden" name="runId" value={runId} />
            {recalc.state.status === "error" && recalc.state.message ? (
              <ActionErrorToast message={recalc.state.message} />
            ) : null}
            <p className="mb-2 text-hint text-muted">{t.finance.payroll.recalculateNote}</p>
            <SubmitButton pendingLabel={t.common.loading} variant="secondary">
              {t.finance.payroll.recalculate}
            </SubmitButton>
          </form>
          <form
            onSubmit={(event) =>
              void submit.submit(event, async () => {
                await desktopBridge()!.submitPayrollRun({ runId });
                if (await stayOffline()) return;
                router.push(`${pathname}?saved=payrollSubmitted`);
              })
            }
            className="border-t border-line pt-4"
          >
            <input type="hidden" name="runId" value={runId} />
            {submit.state.status === "error" && submit.state.message ? (
              <ActionErrorToast message={submit.state.message} />
            ) : null}
            <SubmitButton pendingLabel={t.common.loading} variant="navy">
              {t.finance.payroll.submit}
            </SubmitButton>
          </form>
        </>
      ) : null}

      {status === "APPROVED" && canPost ? (
        <form
          onSubmit={(event) =>
            void post.submit(event, async () => {
              await desktopBridge()!.postPayrollRun({ runId });
              if (await stayOffline()) return;
              router.push(`${pathname}?saved=payrollPosted`);
            })
          }
        >
          <input type="hidden" name="runId" value={runId} />
          {post.state.status === "error" && post.state.message ? (
            <ActionErrorToast message={post.state.message} />
          ) : null}
          <SubmitButton pendingLabel={t.common.loading} variant="navy">
            {t.finance.payroll.post}
          </SubmitButton>
        </form>
      ) : null}

      {status === "POSTED" ? <p className="text-hint text-muted">{t.finance.payroll.locked}</p> : null}
    </div>
  );
}
