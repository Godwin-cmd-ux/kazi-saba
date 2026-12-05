"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import {
  createDebtTransactionAction,
  createDebtorAccountAction,
  deleteDebtTransactionAction,
  deleteDebtorAccountAction,
  updateDebtTransactionAction,
  updateDebtorAccountAction,
} from "@/app/(app)/finance/actions";
import type { FinanceActionState } from "@/lib/finance/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { toDateInput, todayUtc } from "@/lib/hr/format";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";
import { useToast } from "@/components/ui/toast";
import { Modal } from "@/components/ui/modal";
import { useFinanceAction } from "./use-finance-action";

const ACCOUNT_TYPES = ["MINER", "CUSTOMER", "SUPPLIER", "OTHER"] as const;
const TRANSACTION_TYPES = ["ADVANCE", "CHARGE", "REPAYMENT", "CREDIT"] as const;

function ErrorAlert({ state }: { state: FinanceActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export type EditableDebtorAccount = {
  id: string;
  type: (typeof ACCOUNT_TYPES)[number];
  name: string;
  phone: string;
  email: string;
  notes: string;
};

export function DebtorAccountForm({
  t,
  fixedType,
  cancelHref,
  account,
  onCancel,
}: {
  t: Dictionary;
  fixedType?: "MINER";
  cancelHref: string;
  account?: EditableDebtorAccount;
  /** When the form is inside a dialog, cancel closes it instead of navigating. */
  onCancel?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { state, pending, submit } = useFinanceAction(
    account ? updateDebtorAccountAction : createDebtorAccountAction,
  );
  const errors = state.fieldErrors ?? {};
  const { toast } = useToast();

  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          function value(key: string): string {
            const entry = form.get(key);
            return typeof entry === "string" ? entry.trim() : "";
          }
          if (account) {
            await desktopBridge()!.updateDebtorAccount({
              accountId: account.id,
              name: value("name"),
              phone: value("phone"),
              email: value("email"),
              notes: value("notes"),
            });
            onCancel?.();
            if (await desktopIsOffline()) {
              toast("success", t.finance.saved.offline);
              return;
            }
            router.push(`${pathname}?saved=debtorUpdated`);
            return;
          }
          const type = fixedType ?? value("type") ?? "OTHER";
          await desktopBridge()!.saveDebtorAccount({
            type,
            name: value("name"),
            phone: value("phone"),
            email: value("email"),
            notes: value("notes"),
          });
          if (await desktopIsOffline()) {
            toast("success", t.finance.saved.offline);
            return;
          }
          // The account lives only in the local profile until it synchronizes,
          // while the detail page reads the cloud, so return to the register:
          // it renders the local rows and already shows the new account.
          const base = type === "MINER" ? "/finance/miner-advances" : "/finance/debts";
          router.push(base);
        })
      }
      className="space-y-5"
      noValidate
    >
      {account ? <input type="hidden" name="accountId" value={account.id} /> : null}
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      <ErrorAlert state={state} />
      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          {fixedType || account ? (
            <input type="hidden" name="type" value={fixedType ?? account?.type} />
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
            className={fixedType || account ? "sm:col-span-2" : undefined}
          >
            <Input id="account-name" name="name" defaultValue={account?.name} invalid={Boolean(errors.name)} required />
          </Field>
          <Field label={t.finance.debts.phone} htmlFor="account-phone" error={errors.phone?.[0]}>
            <Input id="account-phone" name="phone" type="tel" defaultValue={account?.phone} />
          </Field>
          <Field label={t.finance.debts.email} htmlFor="account-email" error={errors.email?.[0]}>
            <Input id="account-email" name="email" type="email" defaultValue={account?.email} />
          </Field>
          <Field label={t.finance.debts.notes} htmlFor="account-notes" className="sm:col-span-2">
            <Textarea id="account-notes" name="notes" rows={2} defaultValue={account?.notes} />
          </Field>
        </div>
      </section>
      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className={buttonClasses({ variant: "secondary" })}
          >
            {t.common.cancel}
          </button>
        ) : (
          <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
            {t.common.cancel}
          </Link>
        )}
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>
            {account ? t.common.save : t.finance.debts.newAccount}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function DebtorAccountActions({
  t,
  account,
  basePath,
  canDelete,
  deleteBlockedNote,
}: {
  t: Dictionary;
  account: EditableDebtorAccount;
  /** The account's register/detail path, used after a delete. */
  basePath: string;
  canDelete: boolean;
  deleteBlockedNote?: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const { state, pending, submit } = useFinanceAction(deleteDebtorAccountAction);
  const { toast } = useToast();

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4 print-hidden">
      <button
        type="button"
        onClick={() => setEditing(true)}
        title={t.finance.debts.editAccount}
        className={buttonClasses({ variant: "secondary", size: "sm" })}
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden />
        {t.common.edit}
      </button>
      {canDelete ? (
        <form
          aria-label={t.finance.debts.deleteAccount}
          onSubmit={(event) => {
            if (!window.confirm(t.finance.debts.deleteAccountConfirm)) {
              event.preventDefault();
              return;
            }
            void submit(event, async () => {
              await desktopBridge()!.deleteDebtorAccount({ accountId: account.id });
              if (await desktopIsOffline()) {
                toast("success", t.finance.saved.offline);
                return;
              }
              router.push(`${basePath}?saved=debtorDeleted`);
            });
          }}
        >
          <input type="hidden" name="accountId" value={account.id} />
          <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
          <ActionErrorToast message={state.message} />
          <SubmitButton pendingLabel={t.common.loading} variant="danger" className="h-8 w-auto px-3 text-[13px]">
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            {t.common.delete}
          </SubmitButton>
        </form>
      ) : null}
      {!canDelete && deleteBlockedNote ? <p className="text-hint text-muted">{deleteBlockedNote}</p> : null}

      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title={t.finance.debts.editAccount}
        closeLabel={t.common.cancel}
      >
        <DebtorAccountForm
          t={t}
          account={account}
          cancelHref={basePath}
          onCancel={() => setEditing(false)}
        />
      </Modal>
    </div>
  );
}

export type EditableDebtTransaction = {
  id: string;
  type: (typeof TRANSACTION_TYPES)[number];
  amount: string;
  transactionDate: string;
  reference: string;
  notes: string;
};

export function DebtTransactionForm({
  t,
  accountId,
  defaultType = "ADVANCE",
  transaction,
  onCancel,
}: {
  t: Dictionary;
  accountId: string;
  defaultType?: (typeof TRANSACTION_TYPES)[number];
  transaction?: EditableDebtTransaction;
  /** When the form is inside a dialog, cancel closes it instead of navigating. */
  onCancel?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { state, pending, submit } = useFinanceAction(
    transaction ? updateDebtTransactionAction : createDebtTransactionAction,
  );
  const errors = state.fieldErrors ?? {};
  const { toast } = useToast();
  const [type, setType] = useState<string>(transaction?.type ?? defaultType);

  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          function value(key: string): string {
            const entry = form.get(key);
            return typeof entry === "string" ? entry.trim() : "";
          }
          if (transaction) {
            await desktopBridge()!.updateDebtTransaction({
              transactionId: transaction.id,
              accountId,
              type,
              amount: Number(value("amount")),
              transactionDate: value("transactionDate"),
              reference: value("reference"),
              notes: value("notes"),
            });
            onCancel?.();
            if (await desktopIsOffline()) {
              toast("success", t.finance.saved.offline);
              return;
            }
            router.push(`${pathname}?saved=transactionUpdated`);
            return;
          }
          await desktopBridge()!.saveDebtTransaction({
            accountId,
            type,
            amount: Number(value("amount")),
            transactionDate: value("transactionDate"),
            reference: value("reference"),
            notes: value("notes"),
          });
          if (await desktopIsOffline()) {
            toast("success", t.finance.saved.offline);
            return;
          }
          router.push(`${pathname}?saved=transaction`);
        })
      }
      className="space-y-3"
    >
      <input type="hidden" name="accountId" value={accountId} />
      {transaction ? <input type="hidden" name="transactionId" value={transaction.id} /> : null}
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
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
            defaultValue={transaction?.amount}
            invalid={Boolean(errors.amount)}
            required
          />
        </Field>
        <Field label={t.finance.debts.transactionDate} htmlFor="debt-date" required error={errors.transactionDate?.[0]}>
          <Input
            id="debt-date"
            name="transactionDate"
            type="date"
            defaultValue={transaction?.transactionDate ?? toDateInput(todayUtc())}
            required
          />
        </Field>
        <Field label={t.finance.debts.reference} htmlFor="debt-reference">
          <Input id="debt-reference" name="reference" defaultValue={transaction?.reference} />
        </Field>
      </div>
      <Field label={t.finance.debts.notes} htmlFor="debt-notes">
        <Textarea id="debt-notes" name="notes" rows={2} defaultValue={transaction?.notes} />
      </Field>
      <p className="text-hint text-muted">
        {type === "REPAYMENT" || type === "CREDIT" ? t.finance.debts.outstandingNote : t.finance.debts.advanceNote}
      </p>
      {transaction ? <p className="text-hint text-muted">{t.finance.debts.resubmitNote}</p> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className={buttonClasses({ variant: "secondary" })}
          >
            {t.common.cancel}
          </button>
        ) : null}
        <SubmitButton pendingLabel={t.common.loading} variant="navy">
          {transaction ? t.common.save : t.finance.debts.newTransaction}
        </SubmitButton>
      </div>
    </form>
  );
}

export function DebtTransactionActions({
  t,
  accountId,
  transactionId,
  transaction,
  basePath,
  editNote,
  deleteConfirm,
}: {
  t: Dictionary;
  accountId: string;
  transactionId: string;
  transaction: EditableDebtTransaction;
  /** The account page the ledger lives on, used after a delete. */
  basePath: string;
  /** Shown when the row being corrected is already approved and must be re-approved. */
  editNote?: string;
  deleteConfirm?: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const { state, pending, submit } = useFinanceAction(deleteDebtTransactionAction);
  const { toast } = useToast();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => setEditing(true)}
        className={buttonClasses({ variant: "secondary", size: "sm" })}
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden />
        {t.common.edit}
      </button>
      <form
        onSubmit={(event) => {
          if (!window.confirm(deleteConfirm ?? t.finance.debts.deleteConfirm)) {
            event.preventDefault();
            return;
          }
          void submit(event, async () => {
            await desktopBridge()!.deleteDebtTransaction({ transactionId });
            if (await desktopIsOffline()) {
              toast("success", t.finance.saved.offline);
              return;
            }
            router.push(`${basePath}?saved=transactionDeleted`);
          });
        }}
      >
        <input type="hidden" name="transactionId" value={transactionId} />
        <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
        <ActionErrorToast message={state.message} />
        <SubmitButton pendingLabel={t.common.loading} variant="danger" className="h-8 w-auto px-3 text-[13px]">
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
          {t.common.delete}
        </SubmitButton>
      </form>

      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title={t.common.edit}
        description={t.finance.debts.transactionTypes[transaction.type]}
        closeLabel={t.common.cancel}
      >
        {editNote ? (
          <p className="mb-3 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-[11.5px] font-medium leading-5 text-[#7a540f]">
            {editNote}
          </p>
        ) : null}
        <DebtTransactionForm
          t={t}
          accountId={accountId}
          transaction={transaction}
          onCancel={() => setEditing(false)}
        />
      </Modal>
    </div>
  );
}
