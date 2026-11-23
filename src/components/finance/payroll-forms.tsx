"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  approvePayrollAction,
  generatePayrollAction,
  postPayrollAction,
  recalculatePayrollAction,
  rejectPayrollAction,
  submitPayrollAction,
} from "@/app/(app)/finance/actions";
import { initialFinanceState, type FinanceActionState } from "@/lib/finance/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { MONTHS, monthLabel } from "@/lib/finance/format";
import { todayUtc } from "@/lib/hr/format";

function ErrorAlert({ state }: { state: FinanceActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export function PayrollGenerateForm({
  t,
  localeKey,
  cancelHref,
}: {
  t: Dictionary;
  localeKey: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<FinanceActionState, FormData>(
    generatePayrollAction,
    initialFinanceState,
  );
  const errors = state.fieldErrors ?? {};
  const now = todayUtc();

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <ErrorAlert state={state} />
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
  canApprove,
  canPost,
}: {
  t: Dictionary;
  runId: string;
  status: string;
  canSubmit: boolean;
  canApprove: boolean;
  canPost: boolean;
}) {
  const [recalcState, recalcAction] = useActionState<FinanceActionState, FormData>(
    recalculatePayrollAction,
    initialFinanceState,
  );
  const [submitState, submitAction] = useActionState<FinanceActionState, FormData>(
    submitPayrollAction,
    initialFinanceState,
  );
  const [approveState, approveAction] = useActionState<FinanceActionState, FormData>(
    approvePayrollAction,
    initialFinanceState,
  );
  const [rejectState, rejectAction] = useActionState<FinanceActionState, FormData>(
    rejectPayrollAction,
    initialFinanceState,
  );
  const [postState, postAction] = useActionState<FinanceActionState, FormData>(
    postPayrollAction,
    initialFinanceState,
  );

  return (
    <div className="space-y-4">
      {status === "DRAFT" && canSubmit ? (
        <>
          <form action={recalcAction}>
            <input type="hidden" name="runId" value={runId} />
            <ErrorAlert state={recalcState} />
            <p className="mb-2 text-hint text-muted">{t.finance.payroll.recalculateNote}</p>
            <SubmitButton pendingLabel={t.common.loading} variant="secondary">
              {t.finance.payroll.recalculate}
            </SubmitButton>
          </form>
          <form action={submitAction} className="border-t border-line pt-4">
            <input type="hidden" name="runId" value={runId} />
            <ErrorAlert state={submitState} />
            <SubmitButton pendingLabel={t.common.loading} variant="navy">
              {t.finance.payroll.submit}
            </SubmitButton>
          </form>
        </>
      ) : null}

      {status === "SUBMITTED" && canApprove ? (
        <>
          <form action={approveAction}>
            <input type="hidden" name="runId" value={runId} />
            <ErrorAlert state={approveState} />
            <SubmitButton pendingLabel={t.common.loading} variant="success">
              {t.finance.payroll.approve}
            </SubmitButton>
          </form>
          <form action={rejectAction} className="space-y-2 border-t border-line pt-3">
            <input type="hidden" name="runId" value={runId} />
            <ErrorAlert state={rejectState} />
            <Field label={t.finance.payroll.rejectNote} htmlFor="payroll-decision-note">
              <Textarea id="payroll-decision-note" name="decisionNote" rows={2} />
            </Field>
            <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
              {t.finance.payroll.reject}
            </SubmitButton>
          </form>
        </>
      ) : null}

      {status === "APPROVED" && canPost ? (
        <form action={postAction}>
          <input type="hidden" name="runId" value={runId} />
          <ErrorAlert state={postState} />
          <SubmitButton pendingLabel={t.common.loading} variant="navy">
            {t.finance.payroll.post}
          </SubmitButton>
        </form>
      ) : null}

      {status === "POSTED" ? <p className="text-hint text-muted">{t.finance.payroll.locked}</p> : null}
    </div>
  );
}
