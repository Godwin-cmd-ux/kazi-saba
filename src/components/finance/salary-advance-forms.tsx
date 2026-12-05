"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createSalaryAdvanceAction, paySalaryAdvanceAction } from "@/app/(app)/finance/actions";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { toDateInput, todayUtc } from "@/lib/hr/format";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useFinanceAction } from "./use-finance-action";
import { useOfflineSaveNotice } from "@/components/ui/use-offline-notice";

export function SalaryAdvanceForm({
  t,
  employees,
  cancelHref,
}: {
  t: Dictionary;
  employees: { id: string; label: string }[];
  cancelHref: string;
}) {
  const router = useRouter();
  const { state, pending, submit } = useFinanceAction(createSalaryAdvanceAction);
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
          await desktopBridge()!.saveSalaryAdvance({
            employeeId: value("employeeId"),
            amount: Number(value("amount")),
            recoveryMonths: Number(value("recoveryMonths")),
            requestDate: value("requestDate"),
            purpose: value("purpose"),
          });
          if (await stayOffline()) return;
          // The advance lives only in the local profile until it synchronizes,
          // while the detail page reads the cloud, so return to the register:
          // it renders the local rows and already shows the new advance.
          router.push("/finance/salary-advances");
        })
      }
      className="space-y-5"
      noValidate
    >
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={t.finance.salaryAdvances.employee} htmlFor="advance-employee" required error={errors.employeeId?.[0]}>
            <Select id="advance-employee" name="employeeId" defaultValue="" invalid={Boolean(errors.employeeId)} required>
              <option value="">{t.management.fields.selectOption}</option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.finance.salaryAdvances.amount} htmlFor="advance-amount" required error={errors.amount?.[0]}>
            <Input
              id="advance-amount"
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              invalid={Boolean(errors.amount)}
              required
            />
          </Field>
          <Field
            label={t.finance.salaryAdvances.recoveryMonths}
            htmlFor="advance-months"
            required
            error={errors.recoveryMonths?.[0]}
          >
            <Input
              id="advance-months"
              name="recoveryMonths"
              type="number"
              min="1"
              max="24"
              step="1"
              defaultValue="1"
              invalid={Boolean(errors.recoveryMonths)}
              required
            />
          </Field>
          <Field
            label={t.finance.salaryAdvances.requestDate}
            htmlFor="advance-date"
            required
            error={errors.requestDate?.[0]}
          >
            <Input id="advance-date" name="requestDate" type="date" defaultValue={toDateInput(todayUtc())} required />
          </Field>
          <Field label={t.finance.salaryAdvances.purpose} htmlFor="advance-purpose" className="sm:col-span-2">
            <Textarea id="advance-purpose" name="purpose" rows={2} />
          </Field>
        </div>
      </section>
      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{t.finance.salaryAdvances.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function SalaryAdvanceWorkflow({
  t,
  advanceId,
  canPay,
}: {
  t: Dictionary;
  advanceId: string;
  canPay: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { state, pending, submit } = useFinanceAction(paySalaryAdvanceAction);
  const stayOffline = useOfflineSaveNotice(t.finance.saved.offline);

  if (!canPay) return null;

  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          function value(key: string): string {
            const entry = form.get(key);
            return typeof entry === "string" ? entry.trim() : "";
          }
          await desktopBridge()!.paySalaryAdvance({
            advanceId,
            paidOn: value("paidOn"),
            paymentReference: value("paymentReference"),
          });
          if (await stayOffline()) return;
          router.push(`${pathname}?saved=salaryAdvancePaid`);
        })
      }
      className="space-y-3"
    >
      <input type="hidden" name="advanceId" value={advanceId} />
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <h3 className="section-title">{t.finance.salaryAdvances.payTitle}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.finance.salaryAdvances.paidAt} htmlFor="advance-paid-at">
          <Input id="advance-paid-at" name="paidOn" type="date" defaultValue={toDateInput(todayUtc())} />
        </Field>
        <Field label={t.finance.salaryAdvances.paymentReference} htmlFor="advance-payment-reference">
          <Input id="advance-payment-reference" name="paymentReference" />
        </Field>
      </div>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {t.finance.salaryAdvances.pay}
      </SubmitButton>
    </form>
  );
}
