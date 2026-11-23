"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  approveExpenseAction,
  createExpenseAction,
  payExpenseAction,
  rejectExpenseAction,
} from "@/app/(app)/finance/actions";
import { initialFinanceState, type FinanceActionState } from "@/lib/finance/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { toDateInput, todayUtc } from "@/lib/hr/format";

const CATEGORIES = [
  "OFFICE",
  "UTILITIES",
  "TRANSPORT",
  "FUEL",
  "MAINTENANCE",
  "TRAVEL",
  "PROFESSIONAL",
  "OTHER",
] as const;
const METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as const;

function ErrorAlert({ state }: { state: FinanceActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export function ExpenseForm({
  t,
  departments,
  cancelHref,
}: {
  t: Dictionary;
  departments: { id: string; label: string }[];
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<FinanceActionState, FormData>(
    createExpenseAction,
    initialFinanceState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <ErrorAlert state={state} />
      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={t.finance.expenses.expenseDate} htmlFor="expenseDate" required error={errors.expenseDate?.[0]}>
            <Input
              id="expenseDate"
              name="expenseDate"
              type="date"
              defaultValue={toDateInput(todayUtc())}
              required
            />
          </Field>
          <Field label={t.finance.expenses.category} htmlFor="category" required>
            <Select id="category" name="category" defaultValue="OFFICE">
              {CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {t.finance.expenses.categories[category]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.finance.expenses.payee} htmlFor="payee" required error={errors.payee?.[0]}>
            <Input id="payee" name="payee" invalid={Boolean(errors.payee)} required />
          </Field>
          <Field label={t.finance.expenses.amount} htmlFor="amount" required error={errors.amount?.[0]}>
            <Input
              id="amount"
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              invalid={Boolean(errors.amount)}
              required
            />
          </Field>
          <Field label={t.finance.expenses.department} htmlFor="departmentId" error={errors.departmentId?.[0]}>
            <Select id="departmentId" name="departmentId" defaultValue="">
              <option value="">{t.finance.common.none}</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.finance.expenses.supportingRef} htmlFor="supportingRef" error={errors.supportingRef?.[0]}>
            <Input id="supportingRef" name="supportingRef" />
          </Field>
          <Field
            label={t.finance.expenses.description}
            htmlFor="description"
            required
            error={errors.description?.[0]}
            className="sm:col-span-2"
          >
            <Input id="description" name="description" invalid={Boolean(errors.description)} required />
          </Field>
          <Field label={t.finance.common.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={2} />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{t.finance.expenses.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function ExpenseWorkflow({
  t,
  expenseId,
  status,
  canApprove,
  canPay,
}: {
  t: Dictionary;
  expenseId: string;
  status: string;
  canApprove: boolean;
  canPay: boolean;
}) {
  const [approveState, approveAction] = useActionState<FinanceActionState, FormData>(
    approveExpenseAction,
    initialFinanceState,
  );
  const [rejectState, rejectAction] = useActionState<FinanceActionState, FormData>(
    rejectExpenseAction,
    initialFinanceState,
  );
  const [payState, payAction] = useActionState<FinanceActionState, FormData>(
    payExpenseAction,
    initialFinanceState,
  );

  return (
    <div className="space-y-4">
      {status === "SUBMITTED" && canApprove ? (
        <>
          <form action={approveAction} className="space-y-3">
            <input type="hidden" name="expenseId" value={expenseId} />
            <ErrorAlert state={approveState} />
            <SubmitButton pendingLabel={t.common.loading} variant="success">
              {t.finance.expenses.approve}
            </SubmitButton>
          </form>
          <form action={rejectAction} className="space-y-3 border-t border-line pt-4">
            <input type="hidden" name="expenseId" value={expenseId} />
            <ErrorAlert state={rejectState} />
            <Field label={t.finance.expenses.rejectNote} htmlFor="expense-decision-note">
              <Textarea id="expense-decision-note" name="decisionNote" rows={2} />
            </Field>
            <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
              {t.finance.expenses.reject}
            </SubmitButton>
          </form>
        </>
      ) : null}

      {status === "APPROVED" && canPay ? (
        <form action={payAction} className="space-y-3">
          <input type="hidden" name="expenseId" value={expenseId} />
          <ErrorAlert state={payState} />
          <h3 className="section-title">{t.finance.expenses.payTitle}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.finance.expenses.paidOn} htmlFor="expense-paid-on" required>
              <Input id="expense-paid-on" name="paidOn" type="date" defaultValue={toDateInput(todayUtc())} required />
            </Field>
            <Field label={t.finance.expenses.paymentMethod} htmlFor="expense-payment-method">
              <Select id="expense-payment-method" name="paymentMethod" defaultValue="BANK_TRANSFER">
                {METHODS.map((method) => (
                  <option key={method} value={method}>
                    {t.finance.methods[method]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label={t.finance.expenses.paymentReference} htmlFor="expense-payment-reference">
            <Input id="expense-payment-reference" name="paymentReference" />
          </Field>
          <SubmitButton pendingLabel={t.common.loading} variant="navy">
            {t.finance.expenses.pay}
          </SubmitButton>
        </form>
      ) : null}
    </div>
  );
}
