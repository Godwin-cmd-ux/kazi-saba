"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { getDictionary } from "@/lib/locale";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { assertDepartmentAccess } from "@/lib/hr/access";
import { postLedgerEntry, withSerializable } from "@/lib/finance/ledger";
import { roundMoney } from "@/lib/finance/format";
import type { FinanceActionState } from "@/lib/finance/form-state";

class ClearanceWorkflowError extends Error {}

async function auditContext() {
  const headerStore = await headers();
  return clientInfoFromHeaders(headerStore).ipAddress;
}

function failure(message: string): FinanceActionState {
  return { status: "error", message };
}

function revalidateClearance(path?: string) {
  revalidatePath("/finance");
  revalidatePath("/finance/clearance");
  revalidatePath("/finance/transactions");
  revalidatePath("/finance/sales");
  revalidatePath("/finance/expenses");
  revalidatePath("/finance/debts");
  revalidatePath("/finance/salary-advances");
  revalidatePath("/finance/payroll");
  revalidatePath("/procurement/invoices");
  revalidatePath("/gold/purchases");
  revalidatePath("/gold/sales");
  revalidatePath("/chemicals/sales");
  revalidatePath("/management/external-contracts");
  if (path) revalidatePath(path);
}

export async function decideClearanceAction(
  _previous: FinanceActionState,
  formData: FormData,
): Promise<FinanceActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "finance");
  const { t } = await getDictionary();
  if (!hasPermission(user, "finance.clearance.act")) {
    return failure(t.finance.validation.notAllowed);
  }

  const parsed = z
    .object({
      clearanceId: z.string().min(1, t.finance.validation.required),
      decision: z.enum(["CLEARED", "REJECTED"]),
      note: z.string().trim().max(500).optional(),
    })
    .safeParse({
      clearanceId: String(formData.get("clearanceId") ?? "").trim(),
      decision: String(formData.get("decision") ?? ""),
      note: String(formData.get("note") ?? "").trim() || undefined,
    });
  if (!parsed.success) {
    return { status: "error", fieldErrors: parsed.error.flatten().fieldErrors };
  }
  const data = parsed.data;
  if (data.decision === "REJECTED" && !data.note) {
    return { status: "error", fieldErrors: { note: [t.finance.clearance.noteRequired] } };
  }

  const clearance = await prisma.financeClearance.findUnique({ where: { id: data.clearanceId } });
  if (!clearance) return failure(t.finance.validation.notFound);
  if (clearance.status !== "PENDING") return failure(t.finance.clearance.alreadyDecided);
  if (clearance.requestedById === user.id) return failure(t.finance.clearance.selfDecision);

  try {
    await withSerializable(async (tx) => {
      const current = await tx.financeClearance.findUnique({ where: { id: clearance.id } });
      if (!current || current.status !== "PENDING") throw new ClearanceWorkflowError(t.finance.clearance.alreadyDecided);
      if (current.requestedById === user.id) throw new ClearanceWorkflowError(t.finance.clearance.selfDecision);
      const updated = await tx.financeClearance.updateMany({
        where: { id: current.id, status: "PENDING" },
        data: {
          status: data.decision,
          decidedById: user.id,
          decidedAt: new Date(),
          decisionNote: data.note ?? null,
        },
      });
      if (updated.count === 0) throw new ClearanceWorkflowError(t.finance.clearance.alreadyDecided);

      await tx.financeClearanceEvent.create({
        data: {
          clearanceId: clearance.id,
          actorId: user.id,
          action: data.decision,
          note: data.note ?? null,
        },
      });

      if (data.decision === "CLEARED" && current.sourceType === "chemical_sale") {
        await postClearedChemicalSale(tx, current.sourceId, user.id);
      }
      if (data.decision === "CLEARED" && current.sourceType === "sale_payment") {
        await postClearedSalePayment(tx, current.sourceId, user.id);
      }
      if (data.decision === "REJECTED" && current.sourceType === "sale_payment") {
        await tx.salePayment.updateMany({
          where: { id: current.sourceId, status: "PENDING" },
          data: { status: "REJECTED" },
        });
      }
      if (data.decision === "REJECTED" && current.sourceType === "chemical_sale") {
        await tx.financeSale.updateMany({
          where: { sourceType: "chemical_sale", sourceId: clearance.sourceId, status: "SUBMITTED" },
          data: { status: "REJECTED", approvedById: user.id, approvedAt: new Date(), rejectionNote: data.note ?? null },
        });
      }
    });
  } catch (error) {
    if (error instanceof ClearanceWorkflowError) {
      return failure(error.message.startsWith("PAYMENT_") || error.message === "SALE_NOT_FOUND" ? t.finance.clearance.postFailed : error.message);
    }
    return failure(t.chemicals.validation.concurrency);
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: `finance.clearance.${data.decision.toLowerCase()}`,
    module: "finance",
    entityType: "FinanceClearance",
    entityId: clearance.id,
    description: `${data.decision === "CLEARED" ? "Cleared" : "Rejected"} ${clearance.description}`,
    newValue: { status: data.decision, amount: String(clearance.amount) },
    ipAddress: await auditContext(),
  });

  revalidateClearance();
  redirect(`/finance/clearance?saved=${data.decision === "CLEARED" ? "cleared" : "rejected"}`);
}

async function postClearedSalePayment(
  tx: Prisma.TransactionClient,
  paymentId: string,
  actorId: string,
) {
  const payment = await tx.salePayment.findUnique({
    where: { id: paymentId },
    include: { sale: { select: { id: true, status: true, customerName: true, paidAmount: true } } },
  });
  if (!payment) throw new ClearanceWorkflowError("PAYMENT_NOT_FOUND");
  if (payment.status === "POSTED") return;
  if (payment.status !== "PENDING" || payment.sale.status !== "POSTED") {
    throw new ClearanceWorkflowError("PAYMENT_NOT_POSTABLE");
  }
  const updated = await tx.salePayment.updateMany({
    where: { id: payment.id, status: "PENDING" },
    data: { status: "POSTED" },
  });
  if (updated.count === 0) throw new ClearanceWorkflowError("PAYMENT_NOT_POSTABLE");
  await tx.financeSale.update({
    where: { id: payment.saleId },
    data: { paidAmount: String(roundMoney(Number(payment.sale.paidAmount) + Number(payment.amount))) },
  });
  await postLedgerEntry(tx, {
    entryDate: payment.paidAt,
    direction: "INFLOW",
    category: "COLLECTION",
    amount: Number(payment.amount),
    description: `Invoice payment from ${payment.sale.customerName}`,
    sourceType: "sale_payment",
    sourceId: payment.id,
    createdById: actorId,
  });
}

async function postClearedChemicalSale(
  tx: Prisma.TransactionClient,
  saleId: string,
  actorId: string,
) {
  const sale = await tx.chemicalSale.findUnique({
    where: { id: saleId },
    include: { batch: { include: { chemical: { select: { code: true, name: true } } } } },
  });
  if (!sale) return;
  const financeSale = await tx.financeSale.findUnique({
    where: { sourceType_sourceId: { sourceType: "chemical_sale", sourceId: saleId } },
  });
  if (!financeSale || financeSale.status === "POSTED") return;

  await tx.financeSale.update({
    where: { id: financeSale.id },
    data: { status: "POSTED", approvedById: actorId, approvedAt: new Date() },
  });
  await postLedgerEntry(tx, {
    entryDate: sale.saleDate,
    direction: "INFLOW",
    category: "SALES",
    amount: Number(financeSale.total),
    description: `Chemical sale to ${sale.customerName}`,
    sourceType: "finance_sale",
    sourceId: financeSale.id,
    createdById: actorId,
  });
}
