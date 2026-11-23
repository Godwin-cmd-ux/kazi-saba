"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  approveDebtTransactionAction,
  createDebtorAccountAction,
  createDebtTransactionAction,
  rejectDebtTransactionAction,
} from "@/app/(app)/finance/actions";
import { initialFinanceState, type FinanceActionState } from "@/lib/finance/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { toDateInput, todayUtc } from "@/lib/hr/format";

const ACCOUNT_TYPES = ["MINER", "CUSTOMER", "SUPPLIER", "OTHER"] as const;
const TRANSACTION_TYPES = ["ADVANCE", "CHARGE", "REPAYMENT", "CREDIT"] as const;

function ErrorAlert({ state }: { state: FinanceActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export function DebtorAccountForm({
  t,
  fixedType,
  cancelHref,
}: {
  t: Dictionary;
  fixedType?: "MINER";
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<FinanceActionState, FormData>(
    createDebtorAccountAction,
    initialFinanceState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <ErrorAlert state={state} />
      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          {fixedType ? (
            <input type="hidden" name="type" value={fixedType} />
          ) : (
            <Field label={t.finance.debts.accountType} htmlFor="account-type" required>
              <Select id="account-type" name="type" defaultValue="CUSTOMER">
                {ACCOUNT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t.finance.debts.accountTypes[type]}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field
            label={fixedType ? t.finance.minerAdvances.accountName : t.finance.debts.accountName}
            htmlFor="account-name"
            required
            error={errors.name?.[0]}
            className={fixedType ? "sm:col-span-2" : undefined}
          >
            <Input id="account-name" name="name" invalid={Boolean(errors.name)} required />
          </Field>
          <Field label={t.finance.debts.phone} htmlFor="account-phone" error={errors.phone?.[0]}>
            <Input id="account-phone" name="phone" type="tel" />
          </Field>
          <Field label={t.finance.debts.email} htmlFor="account-email" error={errors.email?.[0]}>
            <Input id="account-email" name="email" type="email" />
          </Field>
          <Field label={t.finance.debts.notes} htmlFor="account-notes" className="sm:col-span-2">
            <Textarea id="account-notes" name="notes" rows={2} />
          </Field>
        </div>
      </section>
      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{t.finance.debts.newAccount}</SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function DebtTransactionForm({
  t,
  accountId,
  defaultType = "ADVANCE",
}: {
  t: Dictionary;
  accountId: string;
  defaultType?: (typeof TRANSACTION_TYPES)[number];
}) {
  const [state, formAction] = useActionState<FinanceActionState, FormData>(
    createDebtTransactionAction,
    initialFinanceState,
  );
  const errors = state.fieldErrors ?? {};
  const [type, setType] = useState<string>(defaultType);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="accountId" value={accountId} />
      <ErrorAlert state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.finance.debts.transactionType} htmlFor="debt-type" required>
          <Select id="debt-type" name="type" value={type} onChange={(event) => setType(event.target.value)}>
            {TRANSACTION_TYPES.map((value) => (
              <option key={value} value={value}>
                {t.finance.debts.transactionTypes[value]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t.finance.common.amount} htmlFor="debt-amount" required error={errors.amount?.[0]}>
          <Input
            id="debt-amount"
            name="amount"
            type="number"
            min="0.01"
            step="0.01"
            inputMode="decimal"
            invalid={Boolean(errors.amount)}
            required
          />
        </Field>
        <Field label={t.finance.debts.transactionDate} htmlFor="debt-date" required error={errors.transactionDate?.[0]}>
          <Input id="debt-date" name="transactionDate" type="date" defaultValue={toDateInput(todayUtc())} required />
        </Field>
        <Field label={t.finance.debts.reference} htmlFor="debt-reference">
          <Input id="debt-reference" name="reference" />
        </Field>
      </div>
      <Field label={t.finance.debts.notes} htmlFor="debt-notes">
        <Textarea id="debt-notes" name="notes" rows={2} />
      </Field>
      <p className="text-hint text-muted">
        {type === "REPAYMENT" || type === "CREDIT" ? t.finance.debts.outstandingNote : t.finance.debts.advanceNote}
      </p>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {t.finance.debts.newTransaction}
      </SubmitButton>
    </form>
  );
}

export function DebtTransactionDecision({
  t,
  transactionId,
}: {
  t: Dictionary;
  transactionId: string;
}) {
  const [approveState, approveAction] = useActionState<FinanceActionState, FormData>(
    approveDebtTransactionAction,
    initialFinanceState,
  );
  const [rejectState, rejectAction] = useActionState<FinanceActionState, FormData>(
    rejectDebtTransactionAction,
    initialFinanceState,
  );

  return (
    <div className="space-y-3">
      <form action={approveAction} className="space-y-2">
        <input type="hidden" name="transactionId" value={transactionId} />
        <ErrorAlert state={approveState} />
        <SubmitButton pendingLabel={t.common.loading} variant="success">
          {t.finance.debts.approve}
        </SubmitButton>
      </form>
      <form action={rejectAction} className="space-y-2 border-t border-line pt-3">
        <input type="hidden" name="transactionId" value={transactionId} />
        <ErrorAlert state={rejectState} />
        <Field label={t.finance.debts.rejectNote} htmlFor={`debt-note-${transactionId}`}>
          <Textarea id={`debt-note-${transactionId}`} name="decisionNote" rows={2} />
        </Field>
        <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="text-danger">
          {t.finance.debts.reject}
        </SubmitButton>
      </form>
    </div>
  );
}
