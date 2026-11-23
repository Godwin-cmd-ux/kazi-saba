"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  approveSalaryAdvanceAction,
  createSalaryAdvanceAction,
  paySalaryAdvanceAction,
  rejectSalaryAdvanceAction,
} from "@/app/(app)/finance/actions";
import { initialFinanceState, type FinanceActionState } from "@/lib/finance/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { toDateInput, todayUtc } from "@/lib/hr/format";

function ErrorAlert({ state }: { state: FinanceActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export function SalaryAdvanceForm({
  t,
  employees,
  cancelHref,
}: {
  t: Dictionary;
  employees: { id: string; label: string }[];
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<FinanceActionState, FormData>(
    createSalaryAdvanceAction,
    initialFinanceState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <ErrorAlert state={state} />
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
  status,
  canApprove,
  canPay,
}: {
  t: Dictionary;
  advanceId: string;
  status: string;
  canApprove: boolean;
  canPay: boolean;
}) {
  const [approveState, approveAction] = useActionState<FinanceActionState, FormData>(
    approveSalaryAdvanceAction,
    initialFinanceState,
  );
  const [rejectState, rejectAction] = useActionState<FinanceActionState, FormData>(
    rejectSalaryAdvanceAction,
    initialFinanceState,
  );
  const [payState, payAction] = useActionState<FinanceActionState, FormData>(
    paySalaryAdvanceAction,
    initialFinanceState,
  );

  return (
    <div className="space-y-4">
      {status === "PENDING" && canApprove ? (
        <>
          <form action={approveAction} className="space-y-2">
            <input type="hidden" name="advanceId" value={advanceId} />
            <ErrorAlert state={approveState} />
            <SubmitButton pendingLabel={t.common.loading} variant="success">
              {t.finance.salaryAdvances.approve}
            </SubmitButton>
          </form>
          <form action={rejectAction} className="space-y-2 border-t border-line pt-3">
            <input type="hidden" name="advanceId" value={advanceId} />
            <ErrorAlert state={rejectState} />
            <Field label={t.finance.salaryAdvances.rejectNote} htmlFor="advance-decision-note">
              <Textarea id="advance-decision-note" name="decisionNote" rows={2} />
            </Field>
            <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
              {t.finance.salaryAdvances.reject}
            </SubmitButton>
          </form>
        </>
      ) : null}

      {status === "APPROVED" && canPay ? (
        <form action={payAction} className="space-y-3">
          <input type="hidden" name="advanceId" value={advanceId} />
          <ErrorAlert state={payState} />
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
      ) : null}
    </div>
  );
}
