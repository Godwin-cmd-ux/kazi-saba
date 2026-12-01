"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { DebtTransaction, Prisma } from "@prisma/client";
import type { Dictionary } from "@/i18n";
import { getDictionary } from "@/lib/locale";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { salePaymentIdempotencyKey } from "@/lib/finance/idempotency";
import { assertDepartmentAccess } from "@/lib/hr/access";
import type { FinanceActionState } from "@/lib/finance/form-state";
import {
  computeNssf,
  computePaye,
  debtorRepaymentCapacity,
  monthEnd,
  postLedgerEntry,
  salaryAdvanceBalance,
  syncDebtTransactionLedgerEntry,
  taxBandsFor,
  withSerializable,
} from "@/lib/finance/ledger";
import { debtorNumber, roundMoney, toAmount } from "@/lib/finance/format";
import { ensureFinanceClearance, requireSourceClearance, reviseFinanceClearance } from "@/lib/finance/clearance";
import { canManageDebtorAccount, canModifyDebtTransaction } from "@/lib/finance/visibility";
import { notifySuperAdmins } from "@/lib/notifications/super-admins";
import { parseDateInput, todayUtc } from "@/lib/hr/format";

const TAX_TREATMENTS = ["STANDARD", "ZERO_RATED", "EXEMPT", "UNSPECIFIED"] as const;
const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "MOBILE_MONEY", "CHEQUE"] as const;
const EXPENSE_CATEGORIES = [
  "OFFICE",
  "UTILITIES",
  "TRANSPORT",
  "FUEL",
  "MAINTENANCE",
  "TRAVEL",
  "PROFESSIONAL",
  "OTHER",
] as const;
const DEBTOR_TYPES = ["MINER", "CUSTOMER", "SUPPLIER", "OTHER"] as const;
const DEBT_TRANSACTION_TYPES = ["ADVANCE", "CHARGE", "REPAYMENT", "CREDIT"] as const;

class FinanceWorkflowError extends Error {}

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(formData: FormData, key: string): string | undefined {
  const value = text(formData, key);
  return value.length > 0 ? value : undefined;
}

function numberValue(formData: FormData, key: string): number {
  const raw = text(formData, key);
  return raw.length > 0 ? Number(raw) : Number.NaN;
}

function lineText(values: FormDataEntryValue[], index: number): string {
  const value = values[index];
  return typeof value === "string" ? value.trim() : "";
}

function lineNumber(values: FormDataEntryValue[], index: number): number {
  const raw = lineText(values, index);
  return raw.length > 0 ? Number(raw) : Number.NaN;
}

function denied(t: Dictionary): FinanceActionState {
  return { status: "error", message: t.finance.validation.notAllowed };
}

function toFieldErrors(error: z.ZodError): FinanceActionState {
  return { status: "error", fieldErrors: error.flatten().fieldErrors };
}

function failure(message: string): FinanceActionState {
  return { status: "error", message };
}

async function auditContext() {
  const headerStore = await headers();
  return clientInfoFromHeaders(headerStore).ipAddress;
}

async function assertPayrollRecoveryCapacity(
  tx: Prisma.TransactionClient,
  runId: string,
  t: Dictionary,
) {
  const recoveries = await tx.salaryAdvanceRecovery.groupBy({
    by: ["advanceId"],
    where: { payrollItem: { runId } },
    _sum: { amount: true },
  });
  for (const recovery of recoveries.sort((a, b) => a.advanceId.localeCompare(b.advanceId))) {
    const advance = await tx.salaryAdvance.findUnique({
      where: { id: recovery.advanceId },
      select: { amount: true },
    });
    if (!advance) throw new FinanceWorkflowError(t.finance.validation.notFound);
    await tx.salaryAdvance.update({
      where: { id: recovery.advanceId },
      data: { updatedAt: new Date() },
    });
    const reserved = await tx.salaryAdvanceRecovery.groupBy({
      by: ["advanceId"],
      where: {
        advanceId: recovery.advanceId,
        payrollItem: {
          run: { id: { not: runId }, status: { in: ["SUBMITTED", "APPROVED", "POSTED"] } },
        },
      },
      _sum: { amount: true },
    });
    const reservedAmount = reserved.reduce((sum, row) => sum + Number(row._sum.amount ?? 0), 0);
    if (Number(recovery._sum.amount ?? 0) > Number(advance.amount) - reservedAmount + 0.005) {
      throw new FinanceWorkflowError(t.finance.validation.recoveryExceeds);
    }
  }
}

function revalidateFinance(path?: string) {
  revalidatePath("/finance");
  revalidatePath("/finance/sales");
  revalidatePath("/finance/expenses");
  revalidatePath("/finance/miner-advances");
  revalidatePath("/finance/salary-advances");
  revalidatePath("/finance/payroll");
  revalidatePath("/finance/debts");
  revalidatePath("/finance/clearance");
  revalidatePath("/finance/transactions");
  revalidatePath("/dashboard");
  if (path) revalidatePath(path);
}

const requiredDate = (t: Dictionary) =>
  z.custom<Date>((value) => value instanceof Date, { message: t.finance.validation.dateInvalid });
const dateInput = (formData: FormData, key: string) => parseDateInput(formData.get(key));

async function findOrCreateCustomer(
  db: typeof prisma,
  name: string,
  phone: string | undefined,
  userId: string,
) {
  const existing = await db.customer.findFirst({
    where: { name: { equals: name, mode: "insensitive" } },
  });
  if (existing) return existing;
  return db.customer.create({ data: { name, phone: phone ?? null, createdById: userId } });
}

// ─── Sales ──────────────────────────────────────────────────────────────────

export async function createSaleAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.sales.create")) return denied(t);

  const schema = z.object({
    saleDate: requiredDate(t),
    customerName: z.string().trim().min(2, t.finance.validation.required).max(120),
    customerPhone: z.string().trim().max(40).optional(),
    taxTreatment: z.enum(TAX_TREATMENTS),
    notes: z.string().trim().max(2000).optional(),
  });
  const parsed = schema.safeParse({
    saleDate: dateInput(formData, "saleDate"),
    customerName: text(formData, "customerName"),
    customerPhone: optionalText(formData, "customerPhone"),
    taxTreatment: text(formData, "taxTreatment") || "STANDARD",
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);

  const descriptions = formData.getAll("lineDescription");
  const quantities = formData.getAll("lineQuantity");
  const prices = formData.getAll("lineUnitPrice");
  const discounts = formData.getAll("lineDiscount");

  const lines: { description: string; quantity: number; unitPrice: number; discount: number }[] = [];
  for (let index = 0; index < descriptions.length; index += 1) {
    const description = lineText(descriptions, index);
    const quantity = lineNumber(quantities, index);
    const unitPrice = lineNumber(prices, index);
    const discount = lineNumber(discounts, index);
    const emptyRow = !description && !Number.isFinite(quantity) && !Number.isFinite(unitPrice);
    if (emptyRow) continue;
    if (!description || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
      return failure(t.finance.validation.invalidLine);
    }
    const lineGross = quantity * unitPrice;
    const lineDiscount = Number.isFinite(discount) && discount > 0 ? discount : 0;
    if (lineDiscount > lineGross + 0.005) return failure(t.finance.validation.invalidLine);
    lines.push({ description, quantity, unitPrice, discount: lineDiscount });
  }
  if (lines.length === 0) return failure(t.finance.validation.atLeastOneLine);

  const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0));
  const discountTotal = roundMoney(lines.reduce((sum, line) => sum + line.discount, 0));
  const vatSetting = await prisma.financeSetting.findUnique({ where: { key: "VAT_RATE" } });
  const taxRate =
    parsed.data.taxTreatment === "STANDARD" ? Number(vatSetting?.value ?? 0.18) : 0;
  const taxAmount = roundMoney((subtotal - discountTotal) * taxRate);
  const total = roundMoney(subtotal - discountTotal + taxAmount);
  if (total <= 0) return failure(t.finance.validation.positive);

  const customer = await findOrCreateCustomer(
    prisma,
    parsed.data.customerName,
    parsed.data.customerPhone,
    user.id,
  );

  const sale = await withSerializable(async (tx) => {
    const created = await tx.financeSale.create({
      data: {
        customerId: customer.id,
        customerName: customer.name,
        customerPhone: parsed.data.customerPhone,
        saleDate: parsed.data.saleDate,
        taxTreatment: parsed.data.taxTreatment,
        taxRate: String(taxRate),
        subtotal: String(subtotal),
        discountTotal: String(discountTotal),
        taxAmount: String(taxAmount),
        total: String(total),
        notes: parsed.data.notes,
        createdById: user.id,
        lines: {
          create: lines.map((line, index) => ({
            description: line.description,
            quantity: String(line.quantity),
            unitPrice: String(line.unitPrice),
            discount: String(line.discount),
            lineTotal: String(roundMoney(line.quantity * line.unitPrice - line.discount)),
            sortOrder: index,
          })),
        },
      },
    });
    await ensureFinanceClearance(tx, {
      sourceType: "finance_sale",
      sourceId: created.id,
      departmentCode: "FIN",
      description: `Sale to ${created.customerName}`,
      amount: total,
      requestedById: user.id,
    });
    return created;
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.sale.create",
    module: "finance",
    entityType: "FinanceSale",
    entityId: sale.id,
    description: `Raised invoice for ${sale.customerName} totalling ${total.toLocaleString("en-TZ")} TZS`,
    newValue: { total: String(total), lines: lines.length, taxTreatment: parsed.data.taxTreatment },
    ipAddress: await auditContext(),
  });

  revalidateFinance("/finance/sales");
  redirect(`/finance/sales/${sale.id}?saved=sale`);
}

export async function approveSaleAction(
  _prev: FinanceActionState,
  _formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.sales.approve")) return denied(t);
  return failure(t.finance.validation.notAllowed);
}

export async function rejectSaleAction(
  _prev: FinanceActionState,
  _formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.sales.approve")) return denied(t);
  return failure(t.finance.validation.notAllowed);
}

export async function recordSalePaymentAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.sales.create")) return denied(t);

  const schema = z.object({
    saleId: z.string().min(1, t.finance.validation.required),
    amount: z.number().positive(t.finance.validation.positive).max(1_000_000_000_000),
    paidAt: requiredDate(t),
    method: z.enum(PAYMENT_METHODS),
    reference: z.string().trim().max(80).optional(),
    notes: z.string().trim().max(500).optional(),
  });
  const parsed = schema.safeParse({
    saleId: text(formData, "saleId"),
    amount: numberValue(formData, "amount"),
    paidAt: dateInput(formData, "paidAt"),
    method: text(formData, "method") || "BANK_TRANSFER",
    reference: optionalText(formData, "reference"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;
  const amount = roundMoney(data.amount);
  if (amount < 0.01) return failure(t.finance.validation.positive);
  const idempotencyKey = salePaymentIdempotencyKey({
    userId: user.id,
    saleId: data.saleId,
    amount,
    paidAt: data.paidAt,
    method: data.method,
    reference: data.reference,
  });

  const existing = await prisma.salePayment.findUnique({ where: { idempotencyKey } });
  if (existing) {
    if (existing.status === "REJECTED") return failure(t.finance.validation.alreadyProcessed);
    redirect(`/finance/sales/${existing.saleId}?saved=payment`);
  }

  let paymentId = "";
  let alreadyRecorded = false;
  try {
    const result = await withSerializable(async (tx) => {
      const duplicate = await tx.salePayment.findUnique({ where: { idempotencyKey } });
      if (duplicate) {
        if (duplicate.status === "REJECTED") {
          throw new FinanceWorkflowError(t.finance.validation.alreadyProcessed);
        }
        return { payment: duplicate, created: false };
      }
      const sale = await tx.financeSale.findUnique({ where: { id: data.saleId } });
      if (!sale) throw new FinanceWorkflowError(t.finance.validation.notFound);
      if (sale.status !== "POSTED") throw new FinanceWorkflowError(t.finance.validation.notPosted);
      const pending = await tx.salePayment.aggregate({
        where: { saleId: sale.id, status: "PENDING" },
        _sum: { amount: true },
      });
      const outstanding = roundMoney(Number(sale.total) - Number(sale.paidAmount));
      const available = roundMoney(outstanding - Number(pending._sum.amount ?? 0));
      if (amount > available + 0.005) {
        throw new FinanceWorkflowError(t.finance.validation.overpayment);
      }
      const created = await tx.salePayment.create({
        data: {
          saleId: sale.id,
          amount: String(amount),
          paidAt: data.paidAt,
          method: data.method,
          reference: data.reference,
          notes: data.notes,
          status: "PENDING",
          idempotencyKey,
          receivedById: user.id,
        },
      });
      await ensureFinanceClearance(tx, {
        sourceType: "sale_payment",
        sourceId: created.id,
        departmentCode: "FIN",
        description: `Invoice payment from ${sale.customerName}`,
        amount,
        requestedById: user.id,
      });
      return { payment: created, created: true };
    });
    paymentId = result.payment.id;
    alreadyRecorded = !result.created;
  } catch (error) {
    if (error instanceof FinanceWorkflowError) return failure(error.message);
    return failure(t.chemicals.validation.concurrency);
  }

  if (alreadyRecorded) redirect(`/finance/sales/${data.saleId}?saved=payment`);

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.sale.payment.request",
    module: "finance",
    entityType: "SalePayment",
    entityId: paymentId,
    description: `Submitted invoice payment of ${amount.toLocaleString("en-TZ")} TZS for Finance clearance`,
    newValue: { saleId: data.saleId, amount: String(amount), method: data.method, status: "PENDING" },
    ipAddress: await auditContext(),
  });

  revalidateFinance(`/finance/sales/${data.saleId}`);
  revalidateFinance("/finance/clearance");
  redirect(`/finance/sales/${data.saleId}?saved=payment`);
}

// ─── Office expenses ────────────────────────────────────────────────────────

export async function createExpenseAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.expenses.create")) return denied(t);

  const schema = z.object({
    expenseDate: requiredDate(t),
    category: z.enum(EXPENSE_CATEGORIES),
    payee: z.string().trim().min(2, t.finance.validation.required).max(120),
    description: z.string().trim().min(3, t.finance.validation.required).max(500),
    amount: z.number().positive(t.finance.validation.positive).max(1_000_000_000_000),
    supportingRef: z.string().trim().max(80).optional(),
    departmentId: z.string().optional(),
    notes: z.string().trim().max(1000).optional(),
  });
  const parsed = schema.safeParse({
    expenseDate: dateInput(formData, "expenseDate"),
    category: text(formData, "category") || "OFFICE",
    payee: text(formData, "payee"),
    description: text(formData, "description"),
    amount: numberValue(formData, "amount"),
    supportingRef: optionalText(formData, "supportingRef"),
    departmentId: optionalText(formData, "departmentId"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = { ...parsed.data, amount: roundMoney(parsed.data.amount) };
  if (data.amount < 0.01) return failure(t.finance.validation.positive);

  const expense = await withSerializable(async (tx) => {
    const created = await tx.expense.create({
      data: {
        expenseDate: data.expenseDate,
        category: data.category,
        payee: data.payee,
        description: data.description,
        amount: String(data.amount),
        supportingRef: data.supportingRef,
        departmentId: data.departmentId,
        createdById: user.id,
      },
    });
    await ensureFinanceClearance(tx, {
      sourceType: "expense",
      sourceId: created.id,
      departmentCode: "FIN",
      description: `Expense for ${created.payee}`,
      amount: Number(created.amount),
      requestedById: user.id,
    });
    return created;
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.expense.create",
    module: "finance",
    entityType: "Expense",
    entityId: expense.id,
    description: `Submitted expense claim of ${data.amount.toLocaleString("en-TZ")} TZS to ${data.payee}`,
    newValue: { amount: String(data.amount), category: data.category },
    ipAddress: await auditContext(),
  });

  revalidateFinance("/finance/expenses");
  redirect(`/finance/expenses/${expense.id}?saved=expense`);
}

export async function approveExpenseAction(
  _prev: FinanceActionState,
  _formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.expenses.approve")) return denied(t);
  return failure(t.finance.validation.notAllowed);
}

export async function rejectExpenseAction(
  _prev: FinanceActionState,
  _formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.expenses.approve")) return denied(t);
  return failure(t.finance.validation.notAllowed);
}

export async function payExpenseAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.expenses.create")) return denied(t);

  const schema = z.object({
    expenseId: z.string().min(1, t.finance.validation.required),
    paymentMethod: z.enum(PAYMENT_METHODS),
    paymentReference: z.string().trim().max(80).optional(),
    paidOn: requiredDate(t),
  });
  const parsed = schema.safeParse({
    expenseId: text(formData, "expenseId"),
    paymentMethod: text(formData, "paymentMethod") || "BANK_TRANSFER",
    paymentReference: optionalText(formData, "paymentReference"),
    paidOn: dateInput(formData, "paidOn"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  try {
    await withSerializable(async (tx) => {
      const expense = await tx.expense.findUnique({ where: { id: data.expenseId } });
      if (!expense) throw new FinanceWorkflowError(t.finance.validation.notFound);
      if (expense.status !== "APPROVED") throw new FinanceWorkflowError(t.finance.validation.notApproved);
      if (!(await requireSourceClearance(tx, "expense", expense.id))) {
        throw new FinanceWorkflowError(t.finance.validation.notApproved);
      }
      const updated = await tx.expense.updateMany({
        where: { id: expense.id, status: "APPROVED" },
        data: {
          status: "PAID",
          paidById: user.id,
          paidAt: data.paidOn,
          paymentMethod: data.paymentMethod,
          paymentReference: data.paymentReference,
        },
      });
      if (updated.count === 0) throw new FinanceWorkflowError(t.finance.validation.alreadyPaid);
      await postLedgerEntry(tx, {
        entryDate: data.paidOn,
        direction: "OUTFLOW",
        category: "EXPENSE",
        amount: Number(expense.amount),
        description: `Office expense paid to ${expense.payee}`,
        sourceType: "expense",
        sourceId: expense.id,
        createdById: user.id,
      });
    });
  } catch (error) {
    if (error instanceof FinanceWorkflowError) return failure(error.message);
    return failure(t.chemicals.validation.concurrency);
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.expense.pay",
    module: "finance",
    entityType: "Expense",
    entityId: data.expenseId,
    description: "Recorded office expense payment",
    newValue: { method: data.paymentMethod },
    ipAddress: await auditContext(),
  });

  revalidateFinance(`/finance/expenses/${data.expenseId}`);
  redirect(`/finance/expenses/${data.expenseId}?saved=expensePaid`);
}

// ─── Debtor accounts and transactions ───────────────────────────────────────

export async function createDebtorAccountAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  const type = text(formData, "type") || "OTHER";
  const allowed =
    hasPermission(user, "finance.debts.manage") ||
    (type === "MINER" && hasPermission(user, "finance.miner_advances.create"));
  if (!allowed) return denied(t);

  const schema = z.object({
    type: z.enum(DEBTOR_TYPES),
    name: z.string().trim().min(2, t.finance.validation.required).max(120),
    phone: z.string().trim().max(40).optional(),
    email: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(1000).optional(),
  });
  const parsed = schema.safeParse({
    type,
    name: text(formData, "name"),
    phone: optionalText(formData, "phone"),
    email: optionalText(formData, "email"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  const duplicate = await prisma.debtorAccount.findFirst({
    where: { type: data.type, name: { equals: data.name, mode: "insensitive" } },
    select: { id: true },
  });
  if (duplicate) {
    return {
      status: "error",
      message: t.common.duplicateEntity,
      fieldErrors: { name: [t.common.duplicateEntity] },
    };
  }

  const account = await prisma.debtorAccount.create({
    data: {
      type: data.type,
      name: data.name,
      phone: data.phone,
      email: data.email,
      notes: data.notes,
      createdById: user.id,
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.debtor.create",
    module: "finance",
    entityType: "DebtorAccount",
    entityId: account.id,
    description: `Opened ${data.type.toLowerCase()} debtor account for ${data.name}`,
    newValue: { type: data.type, name: data.name },
    ipAddress: await auditContext(),
  });

  revalidateFinance();
  const base = data.type === "MINER" ? "/finance/miner-advances" : "/finance/debts";
  redirect(`${base}/${account.id}?saved=debtor`);
}

export async function updateDebtorAccountAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  const accountId = text(formData, "accountId");
  if (!accountId) return failure(t.finance.validation.required);
  const existing = await prisma.debtorAccount.findUnique({ where: { id: accountId } });
  if (!existing) return failure(t.finance.validation.notFound);
  if (!canManageDebtorAccount(user, existing)) return denied(t);

  const schema = z.object({
    name: z.string().trim().min(2, t.finance.validation.required).max(120),
    phone: z.string().trim().max(40).optional(),
    email: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(1000).optional(),
  });
  const parsed = schema.safeParse({
    name: text(formData, "name"),
    phone: optionalText(formData, "phone"),
    email: optionalText(formData, "email"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  await prisma.debtorAccount.update({
    where: { id: existing.id },
    data: {
      name: data.name,
      phone: data.phone ?? null,
      email: data.email ?? null,
      notes: data.notes ?? null,
    },
  });
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.debtor.update",
    module: "finance",
    entityType: "DebtorAccount",
    entityId: existing.id,
    description: `Updated ${existing.type.toLowerCase()} debtor account for ${data.name}`,
    oldValue: { name: existing.name, phone: existing.phone, email: existing.email, notes: existing.notes },
    newValue: data,
    ipAddress: await auditContext(),
  });

  revalidateFinance();
  const base = existing.type === "MINER" ? "/finance/miner-advances" : "/finance/debts";
  redirect(`${base}/${existing.id}?saved=debtorUpdated`);
}

export async function deleteDebtorAccountAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  const accountId = text(formData, "accountId");
  if (!accountId) return failure(t.finance.validation.required);
  const existing = await prisma.debtorAccount.findUnique({
    where: { id: accountId },
    include: { transactions: { select: { id: true, status: true } } },
  });
  if (!existing) return failure(t.finance.validation.notFound);
  if (!canManageDebtorAccount(user, existing)) return denied(t);
  // Accounts carrying approved (posted) transactions stay on the books; only
  // unapproved drafts may be withdrawn together with the account itself.
  const hasApproved = (rows: { status: string }[]) => rows.some((row) => row.status === "APPROVED");
  if (hasApproved(existing.transactions)) return failure(t.finance.validation.notAllowed);

  try {
    await withSerializable(async (tx) => {
      const current = await tx.debtorAccount.findUnique({
        where: { id: existing.id },
        include: { transactions: { select: { id: true, status: true } } },
      });
      if (!current || hasApproved(current.transactions)) {
        throw new FinanceWorkflowError(t.finance.validation.notAllowed);
      }
      const transactionIds = current.transactions.map((transaction) => transaction.id);
      if (transactionIds.length > 0) {
        const clearances = await tx.financeClearance.findMany({
          where: { sourceType: "debt_transaction", sourceId: { in: transactionIds } },
          select: { id: true, status: true },
        });
        if (clearances.some((clearance) => clearance.status === "CLEARED")) {
          throw new FinanceWorkflowError(t.finance.validation.notAllowed);
        }
        const clearanceIds = clearances.map((clearance) => clearance.id);
        if (clearanceIds.length > 0) {
          await tx.financeClearanceEvent.deleteMany({ where: { clearanceId: { in: clearanceIds } } });
          await tx.financeClearance.deleteMany({
            where: { id: { in: clearanceIds }, status: { in: ["PENDING", "REJECTED"] } },
          });
        }
        await tx.debtTransaction.deleteMany({
          where: { id: { in: transactionIds }, status: { in: ["PENDING", "REJECTED"] } },
        });
      }
      const removed = await tx.debtorAccount.deleteMany({ where: { id: current.id } });
      if (removed.count === 0) throw new FinanceWorkflowError(t.finance.validation.notAllowed);
    });
  } catch (error) {
    if (error instanceof FinanceWorkflowError) return failure(error.message);
    return failure(t.chemicals.validation.concurrency);
  }
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.debtor.delete",
    module: "finance",
    entityType: "DebtorAccount",
    entityId: existing.id,
    description: `Deleted ${existing.type.toLowerCase()} debtor account for ${existing.name}`,
    oldValue: {
      name: existing.name,
      type: existing.type,
      phone: existing.phone,
      email: existing.email,
      withdrawnTransactions: existing.transactions.length,
    },
    ipAddress: await auditContext(),
  });

  revalidateFinance();
  redirect(`${existing.type === "MINER" ? "/finance/miner-advances" : "/finance/debts"}?saved=debtorDeleted`);
}

export async function createDebtTransactionAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();

  const schema = z.object({
    accountId: z.string().min(1, t.finance.validation.required),
    type: z.enum(DEBT_TRANSACTION_TYPES),
    amount: z.number().positive(t.finance.validation.positive).max(1_000_000_000_000),
    transactionDate: requiredDate(t),
    reference: z.string().trim().max(80).optional(),
    notes: z.string().trim().max(1000).optional(),
  });
  const parsed = schema.safeParse({
    accountId: text(formData, "accountId"),
    type: text(formData, "type") || "ADVANCE",
    amount: numberValue(formData, "amount"),
    transactionDate: dateInput(formData, "transactionDate"),
    reference: optionalText(formData, "reference"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = { ...parsed.data, amount: roundMoney(parsed.data.amount) };
  if (data.amount < 0.01) return failure(t.finance.validation.positive);

  const account = await prisma.debtorAccount.findUnique({ where: { id: data.accountId } });
  if (!account) return failure(t.finance.validation.notFound);
  const allowed =
    hasPermission(user, "finance.debts.manage") ||
    (account.type === "MINER" && hasPermission(user, "finance.miner_advances.create"));
  if (!allowed) return denied(t);

  let transaction: DebtTransaction;
  try {
    transaction = await withSerializable(async (tx) => {
      await tx.debtorAccount.update({
        where: { id: account.id },
        data: { updatedAt: new Date() },
      });
      if (data.type === "REPAYMENT" || data.type === "CREDIT") {
        const available = await debtorRepaymentCapacity(tx, account.id);
        if (data.amount > available + 0.005) throw new FinanceWorkflowError(t.finance.validation.overRepayment);
      }
      const created = await tx.debtTransaction.create({
        data: {
          accountId: account.id,
          type: data.type,
          amount: String(roundMoney(data.amount)),
          transactionDate: data.transactionDate,
          reference: data.reference,
          notes: data.notes,
          createdById: user.id,
        },
      });
      await ensureFinanceClearance(tx, {
        sourceType: "debt_transaction",
        sourceId: created.id,
        departmentCode: "FIN",
        description: `${created.type} for ${account.name}`,
        amount: Number(created.amount),
        requestedById: user.id,
      });
      return created;
    });
  } catch (error) {
    if (error instanceof FinanceWorkflowError) return failure(error.message);
    return failure(t.chemicals.validation.concurrency);
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.debt.transaction.create",
    module: "finance",
    entityType: "DebtTransaction",
    entityId: transaction.id,
    description: `Recorded ${data.type.toLowerCase()} of ${data.amount.toLocaleString("en-TZ")} TZS for ${account.name}`,
    newValue: { type: data.type, amount: String(data.amount), account: account.name },
    ipAddress: await auditContext(),
  });

  revalidateFinance();
  const base = account.type === "MINER" ? "/finance/miner-advances" : "/finance/debts";
  redirect(`${base}/${account.id}?saved=transaction`);
}

export async function updateDebtTransactionAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();

  const schema = z.object({
    accountId: z.string().min(1, t.finance.validation.required),
    transactionId: z.string().min(1, t.finance.validation.required),
    type: z.enum(DEBT_TRANSACTION_TYPES),
    amount: z.number().positive(t.finance.validation.positive).max(1_000_000_000_000),
    transactionDate: requiredDate(t),
    reference: z.string().trim().max(80).optional(),
    notes: z.string().trim().max(1000).optional(),
  });
  const parsed = schema.safeParse({
    accountId: text(formData, "accountId"),
    transactionId: text(formData, "transactionId"),
    type: text(formData, "type") || "ADVANCE",
    amount: numberValue(formData, "amount"),
    transactionDate: dateInput(formData, "transactionDate"),
    reference: optionalText(formData, "reference"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = { ...parsed.data, amount: roundMoney(parsed.data.amount) };
  if (data.amount < 0.01) return failure(t.finance.validation.positive);

  const account = await prisma.debtorAccount.findUnique({ where: { id: data.accountId } });
  const existing = await prisma.debtTransaction.findUnique({ where: { id: data.transactionId } });
  if (!account || !existing || existing.accountId !== account.id) return failure(t.finance.validation.notFound);
  if (!canModifyDebtTransaction(user, account, existing)) return denied(t);
  // A cleared miner advance can still be corrected. The row keeps its approved
  // status, so the clearance, the posted ledger row and the balance move with
  // it and Super Administrators receive an edit report.
  const revisingApproved = existing.status === "APPROVED";

  try {
    await withSerializable(async (tx) => {
      const current = await tx.debtTransaction.findUnique({ where: { id: existing.id } });
      if (!current || !canModifyDebtTransaction(user, account, current)) {
        throw new FinanceWorkflowError(t.finance.validation.notAllowed);
      }
      const revising = current.status === "APPROVED";
      if (data.type === "REPAYMENT" || data.type === "CREDIT") {
        const available = await debtorRepaymentCapacity(
          tx,
          account.id,
          revising ? undefined : current.id,
          revising ? { type: current.type, amount: toAmount(current.amount) } : undefined,
        );
        if (data.amount > available + 0.005) throw new FinanceWorkflowError(t.finance.validation.overRepayment);
      }
      const fields = {
        type: data.type,
        amount: String(roundMoney(data.amount)),
        transactionDate: data.transactionDate,
        reference: data.reference ?? null,
        notes: data.notes ?? null,
      };
      const updated = await tx.debtTransaction.updateMany({
        where: {
          id: current.id,
          accountId: account.id,
          status: revising ? "APPROVED" : { in: ["PENDING", "REJECTED"] },
        },
        data: revising
          ? fields
          : { ...fields, status: "PENDING", decidedById: null, decidedAt: null, decisionNote: null },
      });
      if (updated.count === 0) throw new FinanceWorkflowError(t.finance.validation.notAllowed);
      if (revising) {
        await reviseFinanceClearance(tx, {
          sourceType: "debt_transaction",
          sourceId: current.id,
          description: `${data.type} for ${account.name}`,
          amount: data.amount,
          actorId: user.id,
          note: `Corrected after approval: ${current.type} ${toAmount(current.amount).toLocaleString("en-TZ")} -> ${data.type} ${data.amount.toLocaleString("en-TZ")}`,
        });
        await syncDebtTransactionLedgerEntry(
          tx,
          { id: current.id, type: data.type, amount: data.amount, transactionDate: data.transactionDate },
          account.name,
          user.id,
        );
      } else {
        await ensureFinanceClearance(tx, {
          sourceType: "debt_transaction",
          sourceId: current.id,
          departmentCode: "FIN",
          description: `${data.type} for ${account.name}`,
          amount: data.amount,
          requestedById: user.id,
          forceRefresh: true,
        });
      }
      if (revising) {
        await notifySuperAdmins(tx, {
          type: "finance.debt.approvedEdit",
          title: `Approved miner advance edited - ${debtorNumber(account.seq)}`,
          body: `${user.fullName} corrected ${current.type} of ${toAmount(current.amount).toLocaleString("en-TZ")} TZS to ${data.type} of ${data.amount.toLocaleString("en-TZ")} TZS for ${account.name} (${debtorNumber(account.seq)}).`,
        });
      }
    });
  } catch (error) {
    if (error instanceof FinanceWorkflowError) return failure(error.message);
    return failure(t.chemicals.validation.concurrency);
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.debt.transaction.update",
    module: "finance",
    entityType: "DebtTransaction",
    entityId: existing.id,
    description: revisingApproved
      ? `Corrected approved ${existing.type.toLowerCase()} of ${toAmount(existing.amount).toLocaleString("en-TZ")} TZS for ${account.name} and notified Super Administrators`
      : `Updated ${data.type.toLowerCase()} of ${data.amount.toLocaleString("en-TZ")} TZS for ${account.name} and resubmitted it for approval`,
    oldValue: {
      type: existing.type,
      amount: String(existing.amount),
      transactionDate: existing.transactionDate,
      reference: existing.reference,
      notes: existing.notes,
      status: existing.status,
    },
    newValue: {
      type: data.type,
      amount: String(data.amount),
      account: account.name,
      status: revisingApproved ? "APPROVED" : "PENDING",
    },
    ipAddress: await auditContext(),
  });

  revalidateFinance();
  const base = account.type === "MINER" ? "/finance/miner-advances" : "/finance/debts";
  redirect(`${base}/${account.id}?saved=${revisingApproved ? "transactionRevised" : "transactionUpdated"}`);
}

export async function deleteDebtTransactionAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  const transactionId = text(formData, "transactionId");
  if (!transactionId) return failure(t.finance.validation.required);

  const existing = await prisma.debtTransaction.findUnique({
    where: { id: transactionId },
    include: { account: true },
  });
  if (!existing) return failure(t.finance.validation.notFound);
  if (!canModifyDebtTransaction(user, existing.account, existing)) return denied(t);
  // Deleting an approved miner advance withdraws the posted money movement with
  // it: the ledger row and the clearance go, and Super Administrators receive a
  // delete report.
  const deletingApproved = existing.status === "APPROVED";

  try {
    await withSerializable(async (tx) => {
      const current = await tx.debtTransaction.findUnique({
        where: { id: existing.id },
        include: { account: true },
      });
      if (!current || !canModifyDebtTransaction(user, current.account, current)) {
        throw new FinanceWorkflowError(t.finance.validation.notAllowed);
      }
      const approved = current.status === "APPROVED";
      const [clearance, ledgerEntry] = await Promise.all([
        tx.financeClearance.findUnique({
          where: { sourceType_sourceId: { sourceType: "debt_transaction", sourceId: current.id } },
        }),
        tx.financeLedgerEntry.findFirst({
          where: { sourceType: "debt_transaction", sourceId: current.id },
          select: { id: true },
        }),
      ]);
      if (!approved && (clearance?.status === "CLEARED" || ledgerEntry)) {
        throw new FinanceWorkflowError(t.finance.validation.notAllowed);
      }
      if (clearance) {
        await tx.financeClearanceEvent.deleteMany({ where: { clearanceId: clearance.id } });
        await tx.financeClearance.delete({ where: { id: clearance.id } });
      }
      if (ledgerEntry) {
        await tx.financeLedgerEntry.delete({ where: { id: ledgerEntry.id } });
      }
      const deleted = await tx.debtTransaction.deleteMany({
        where: { id: current.id, status: approved ? "APPROVED" : { in: ["PENDING", "REJECTED"] } },
      });
      if (deleted.count === 0) throw new FinanceWorkflowError(t.finance.validation.notAllowed);
      await tx.debtorAccount.update({ where: { id: current.accountId }, data: { updatedAt: new Date() } });
      if (approved) {
        await notifySuperAdmins(tx, {
          type: "finance.debt.approvedDelete",
          title: `Approved miner advance deleted - ${debtorNumber(current.account.seq)}`,
          body: `${user.fullName} deleted approved ${current.type} of ${toAmount(current.amount).toLocaleString("en-TZ")} TZS for ${current.account.name} (${debtorNumber(current.account.seq)}).`,
        });
      }
    });
  } catch (error) {
    if (error instanceof FinanceWorkflowError) return failure(error.message);
    return failure(t.chemicals.validation.concurrency);
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.debt.transaction.delete",
    module: "finance",
    entityType: "DebtTransaction",
    entityId: existing.id,
    description: deletingApproved
      ? `Deleted approved ${existing.type.toLowerCase()} of ${toAmount(existing.amount).toLocaleString("en-TZ")} TZS for ${existing.account.name} and notified Super Administrators`
      : `Withdrew unapproved ${existing.type.toLowerCase()} of ${String(existing.amount)} TZS for ${existing.account.name}`,
    oldValue: {
      type: existing.type,
      amount: String(existing.amount),
      transactionDate: existing.transactionDate,
      reference: existing.reference,
      notes: existing.notes,
      status: existing.status,
      createdById: existing.createdById,
    },
    ipAddress: await auditContext(),
  });

  revalidateFinance();
  const base = existing.account.type === "MINER" ? "/finance/miner-advances" : "/finance/debts";
  redirect(`${base}/${existing.accountId}?saved=${deletingApproved ? "transactionRevoked" : "transactionDeleted"}`);
}


// ─── Salary advances ────────────────────────────────────────────────────────

export async function createSalaryAdvanceAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.salary_advances.create")) return denied(t);

  const schema = z.object({
    employeeId: z.string().min(1, t.finance.validation.required),
    amount: z.number().positive(t.finance.validation.positive).max(1_000_000_000),
    recoveryMonths: z.number().int().min(1).max(24),
    requestDate: requiredDate(t),
    purpose: z.string().trim().max(500).optional(),
  });
  const parsed = schema.safeParse({
    employeeId: text(formData, "employeeId"),
    amount: numberValue(formData, "amount"),
    recoveryMonths: numberValue(formData, "recoveryMonths"),
    requestDate: dateInput(formData, "requestDate"),
    purpose: optionalText(formData, "purpose"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = { ...parsed.data, amount: roundMoney(parsed.data.amount) };
  if (data.amount < 0.01) return failure(t.finance.validation.positive);

  const employee = await prisma.employee.findUnique({ where: { id: data.employeeId } });
  if (!employee || employee.status !== "ACTIVE") return failure(t.finance.validation.notFound);

  const advance = await withSerializable(async (tx) => {
    const created = await tx.salaryAdvance.create({
      data: {
        employeeId: employee.id,
        amount: String(data.amount),
        recoveryMonths: data.recoveryMonths,
        purpose: data.purpose,
        requestDate: data.requestDate,
        createdById: user.id,
      },
    });
    await ensureFinanceClearance(tx, {
      sourceType: "salary_advance",
      sourceId: created.id,
      departmentCode: "FIN",
      description: `Salary advance for ${employee.fullName}`,
      amount: Number(created.amount),
      requestedById: user.id,
    });
    return created;
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.salary_advance.create",
    module: "finance",
    entityType: "SalaryAdvance",
    entityId: advance.id,
    description: `Requested salary advance of ${data.amount.toLocaleString("en-TZ")} TZS for ${employee.fullName}`,
    newValue: { amount: String(data.amount), recoveryMonths: data.recoveryMonths },
    ipAddress: await auditContext(),
  });

  revalidateFinance("/finance/salary-advances");
  redirect(`/finance/salary-advances/${advance.id}?saved=salaryAdvance`);
}

export async function approveSalaryAdvanceAction(
  _prev: FinanceActionState,
  _formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.salary_advances.approve")) return denied(t);
  return failure(t.finance.validation.notAllowed);
}

export async function rejectSalaryAdvanceAction(
  _prev: FinanceActionState,
  _formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.salary_advances.approve")) return denied(t);
  return failure(t.finance.validation.notAllowed);
}

export async function paySalaryAdvanceAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.salary_advances.create")) return denied(t);

  const advanceId = text(formData, "advanceId");
  const paymentReference = optionalText(formData, "paymentReference");
  const paidOn = dateInput(formData, "paidOn") ?? todayUtc();

  try {
    await withSerializable(async (tx) => {
      const advance = await tx.salaryAdvance.findUnique({ where: { id: advanceId } });
      if (!advance) throw new FinanceWorkflowError(t.finance.validation.notFound);
      if (advance.status !== "APPROVED") throw new FinanceWorkflowError(t.finance.validation.notApproved);
      if (!(await requireSourceClearance(tx, "salary_advance", advance.id))) {
        throw new FinanceWorkflowError(t.finance.validation.notApproved);
      }
      const updated = await tx.salaryAdvance.updateMany({
        where: { id: advance.id, status: "APPROVED" },
        data: {
          status: "PAID",
          paidById: user.id,
          paidAt: paidOn,
          paymentReference,
        },
      });
      if (updated.count === 0) throw new FinanceWorkflowError(t.finance.validation.alreadyPaid);
      await postLedgerEntry(tx, {
        entryDate: paidOn,
        direction: "OUTFLOW",
        category: "SALARY_ADVANCE",
        amount: Number(advance.amount),
        description: `Salary advance paid${paymentReference ? ` · ${paymentReference}` : ""}`,
        sourceType: "salary_advance",
        sourceId: advance.id,
        createdById: user.id,
      });
    });
  } catch (error) {
    if (error instanceof FinanceWorkflowError) return failure(error.message);
    return failure(t.chemicals.validation.concurrency);
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.salary_advance.pay",
    module: "finance",
    entityType: "SalaryAdvance",
    entityId: advanceId,
    description: "Recorded salary advance payment",
    newValue: { paymentReference: paymentReference ?? null },
    ipAddress: await auditContext(),
  });

  revalidateFinance(`/finance/salary-advances/${advanceId}`);
  redirect(`/finance/salary-advances/${advanceId}?saved=salaryAdvancePaid`);
}

// ─── Payroll ────────────────────────────────────────────────────────────────

async function buildPayrollItems(
  tx: Parameters<Parameters<typeof withSerializable>[0]>[0],
  runId: string,
  year: number,
  month: number,
) {
  const employees = await tx.employee.findMany({
    where: { status: "ACTIVE", basicSalaryTzs: { not: null } },
    select: { id: true, basicSalaryTzs: true },
    orderBy: { seq: "asc" },
  });
  if (employees.length === 0) throw new FinanceWorkflowError("NO_EMPLOYEES");

  const bands = await taxBandsFor(tx, monthEnd(year, month));
  const settings = await tx.financeSetting.findMany({
    where: { key: { in: ["NSSF_EMPLOYEE_RATE", "NSSF_EMPLOYER_RATE"] } },
  });
  const settingValue = (key: string, fallback: number) =>
    Number(settings.find((setting) => setting.key === key)?.value ?? fallback);
  const employeeRate = settingValue("NSSF_EMPLOYEE_RATE", 0.1);
  const employerRate = settingValue("NSSF_EMPLOYER_RATE", 0.1);

  for (const employee of employees) {
    const basic = roundMoney(Number(employee.basicSalaryTzs));
    const advances = await tx.salaryAdvance.findMany({
      where: { employeeId: employee.id, status: { in: ["PAID", "CLOSED"] } },
      include: {
        recoveries: {
          where: { payrollItem: { run: { status: "POSTED" } } },
          select: { amount: true },
        },
      },
      orderBy: { requestDate: "asc" },
    });

    let advanceId: string | null = null;
    let recovery = 0;
    for (const advance of advances) {
      const recovered = advance.recoveries.reduce((sum, row) => sum + Number(row.amount), 0);
      const outstanding = roundMoney(Number(advance.amount) - recovered);
      if (outstanding <= 0.005) continue;
      const installment = roundMoney(Number(advance.amount) / Math.max(1, advance.recoveryMonths));
      recovery = Math.min(installment, outstanding);
      advanceId = advance.id;
      break;
    }

    const paye = computePaye(basic, bands);
    const nssfEmployee = computeNssf(basic, employeeRate);
    const nssfEmployer = computeNssf(basic, employerRate);
    let net = roundMoney(basic - paye - nssfEmployee - recovery);
    if (net < 0) {
      recovery = roundMoney(Math.max(0, recovery + net));
      net = roundMoney(basic - paye - nssfEmployee - recovery);
    }

    await tx.payrollItem.create({
      data: {
        runId,
        employeeId: employee.id,
        basicSalary: String(basic),
        grossSalary: String(basic),
        paye: String(paye),
        nssfEmployee: String(nssfEmployee),
        nssfEmployer: String(nssfEmployer),
        advanceRecovery: String(recovery),
        netSalary: String(net),
        employerCost: String(roundMoney(basic + nssfEmployer)),
        recoveries:
          advanceId && recovery > 0
            ? { create: [{ advanceId, amount: String(recovery) }] }
            : undefined,
      },
    });
  }

  return employees.length;
}

export async function generatePayrollAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.payroll.create")) return denied(t);

  const schema = z.object({
    year: z.number().int().min(2000).max(2100),
    month: z.number().int().min(1).max(12),
    notes: z.string().trim().max(500).optional(),
  });
  const currentYear = todayUtc().getUTCFullYear();
  const parsed = schema.safeParse({
    year: numberValue(formData, "year") || currentYear,
    month: numberValue(formData, "month") || 1,
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return failure(t.finance.validation.periodInvalid);
  const data = parsed.data;

  const existing = await prisma.payrollRun.findUnique({
    where: { year_month: { year: data.year, month: data.month } },
  });
  if (existing) return failure(t.finance.validation.payrollExists);

  let runId = "";
  try {
    runId = await withSerializable(async (tx) => {
      const run = await tx.payrollRun.create({
        data: {
          year: data.year,
          month: data.month,
          notes: data.notes,
          createdById: user.id,
        },
      });
      await buildPayrollItems(tx, run.id, data.year, data.month);
      return run.id;
    });
  } catch (error) {
    if (error instanceof FinanceWorkflowError) {
      return failure(error.message === "NO_EMPLOYEES" ? t.finance.validation.noEmployees : error.message);
    }
    return failure(t.chemicals.validation.concurrency);
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.payroll.generate",
    module: "finance",
    entityType: "PayrollRun",
    entityId: runId,
    description: `Generated payroll run for ${data.month}/${data.year}`,
    newValue: { year: data.year, month: data.month },
    ipAddress: await auditContext(),
  });

  revalidateFinance("/finance/payroll");
  redirect(`/finance/payroll/${runId}?saved=payroll`);
}

export async function recalculatePayrollAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.payroll.create")) return denied(t);

  const runId = text(formData, "runId");
  try {
    await withSerializable(async (tx) => {
      const run = await tx.payrollRun.findUnique({ where: { id: runId } });
      if (!run) throw new FinanceWorkflowError(t.finance.validation.notFound);
      if (run.status !== "DRAFT") throw new FinanceWorkflowError(t.finance.validation.alreadyProcessed);
      await tx.payrollItem.deleteMany({ where: { runId: run.id } });
      await buildPayrollItems(tx, run.id, run.year, run.month);
    });
  } catch (error) {
    if (error instanceof FinanceWorkflowError) {
      return failure(error.message === "NO_EMPLOYEES" ? t.finance.validation.noEmployees : error.message);
    }
    return failure(t.chemicals.validation.concurrency);
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.payroll.recalculate",
    module: "finance",
    entityType: "PayrollRun",
    entityId: runId,
    description: "Recalculated draft payroll run",
    ipAddress: await auditContext(),
  });

  revalidateFinance(`/finance/payroll/${runId}`);
  redirect(`/finance/payroll/${runId}?saved=recalculated`);
}

export async function submitPayrollAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.payroll.create")) return denied(t);

  const runId = text(formData, "runId");
  try {
    await withSerializable(async (tx) => {
      const run = await tx.payrollRun.findUnique({
        where: { id: runId },
        include: { items: { select: { netSalary: true } } },
      });
      if (!run || run.status !== "DRAFT") throw new FinanceWorkflowError(t.finance.validation.alreadyProcessed);
      await assertPayrollRecoveryCapacity(tx, run.id, t);
      const netTotal = roundMoney(run.items.reduce((sum, item) => sum + Number(item.netSalary), 0));
      const updated = await tx.payrollRun.updateMany({
        where: { id: run.id, status: "DRAFT" },
        data: { status: "SUBMITTED", submittedAt: new Date() },
      });
      if (updated.count === 0) throw new FinanceWorkflowError(t.finance.validation.alreadyProcessed);
      await ensureFinanceClearance(tx, {
        sourceType: "payroll_run",
        sourceId: run.id,
        departmentCode: "FIN",
        description: `Payroll ${run.year}-${String(run.month).padStart(2, "0")}`,
        amount: netTotal,
        requestedById: user.id,
      });
    });
  } catch (error) {
    if (error instanceof FinanceWorkflowError) return failure(error.message);
    return failure(t.chemicals.validation.concurrency);
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.payroll.submit",
    module: "finance",
    entityType: "PayrollRun",
    entityId: runId,
    description: "Submitted payroll run for approval",
    ipAddress: await auditContext(),
  });

  revalidateFinance(`/finance/payroll/${runId}`);
  redirect(`/finance/payroll/${runId}?saved=payrollSubmitted`);
}

export async function approvePayrollAction(
  _prev: FinanceActionState,
  _formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.payroll.approve")) return denied(t);
  return failure(t.finance.validation.notAllowed);
}

export async function rejectPayrollAction(
  _prev: FinanceActionState,
  _formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.payroll.approve")) return denied(t);
  return failure(t.finance.validation.notAllowed);
}

export async function postPayrollAction(
  _prev: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.payroll.post")) return denied(t);

  const runId = text(formData, "runId");
  try {
    await withSerializable(async (tx) => {
      const run = await tx.payrollRun.findUnique({
        where: { id: runId },
        include: { items: { select: { netSalary: true } } },
      });
      if (!run) throw new FinanceWorkflowError(t.finance.validation.notFound);
      if (run.status !== "APPROVED") throw new FinanceWorkflowError(t.finance.validation.notApproved);
      if (!(await requireSourceClearance(tx, "payroll_run", run.id))) {
        throw new FinanceWorkflowError(t.finance.validation.notApproved);
      }
      await assertPayrollRecoveryCapacity(tx, run.id, t);

      const updated = await tx.payrollRun.updateMany({
        where: { id: run.id, status: "APPROVED" },
        data: { status: "POSTED", postedById: user.id, postedAt: new Date() },
      });
      if (updated.count === 0) throw new FinanceWorkflowError(t.finance.validation.alreadyProcessed);

      const netTotal = roundMoney(run.items.reduce((sum, item) => sum + Number(item.netSalary), 0));
      await postLedgerEntry(tx, {
        entryDate: monthEnd(run.year, run.month),
        direction: "OUTFLOW",
        category: "PAYROLL",
        amount: netTotal,
        description: `Payroll ${run.month}/${run.year} net pay`,
        sourceType: "payroll_run",
        sourceId: run.id,
        createdById: user.id,
      });

      const recovered = await tx.salaryAdvanceRecovery.groupBy({
        by: ["advanceId"],
        where: { payrollItem: { runId: run.id } },
        _sum: { amount: true },
      });
      for (const row of recovered) {
        const balance = await salaryAdvanceBalance(tx, row.advanceId);
        if (balance <= 0.005) {
          await tx.salaryAdvance.update({
            where: { id: row.advanceId },
            data: { status: "CLOSED" },
          });
        }
      }
    });
  } catch (error) {
    if (error instanceof FinanceWorkflowError) return failure(error.message);
    return failure(t.chemicals.validation.concurrency);
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "finance.payroll.post",
    module: "finance",
    entityType: "PayrollRun",
    entityId: runId,
    description: "Posted payroll run and advance recoveries",
    ipAddress: await auditContext(),
  });

  revalidateFinance(`/finance/payroll/${runId}`);
  redirect(`/finance/payroll/${runId}?saved=payrollPosted`);
}
