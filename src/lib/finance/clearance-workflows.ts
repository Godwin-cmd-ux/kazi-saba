import type { Prisma } from "@prisma/client";
import { stockSnapshot } from "@/lib/chemicals/ledger";
import { availableFineAt } from "@/lib/gold/ledger";
import { roundMoney } from "@/lib/finance/format";
import { debtorRepaymentCapacity, postLedgerEntry } from "@/lib/finance/ledger";
import { poMatchSnapshot } from "@/lib/procurement/match";

export class ClearanceSourceError extends Error {
  constructor() {
    super("Source is not ready for this clearance decision");
    this.name = "ClearanceSourceError";
  }
}

async function postClearedSalePayment(
  tx: Prisma.TransactionClient,
  paymentId: string,
  actorId: string,
) {
  const payment = await tx.salePayment.findUnique({
    where: { id: paymentId },
    include: { sale: { select: { id: true, status: true, customerName: true, paidAmount: true, total: true } } },
  });
  if (!payment) throw new ClearanceSourceError();
  if (payment.status === "POSTED") return;
  if (payment.status !== "PENDING" || payment.sale.status !== "POSTED") throw new ClearanceSourceError();
  const pending = await tx.salePayment.aggregate({
    where: { saleId: payment.saleId, status: "PENDING", id: { not: payment.id } },
    _sum: { amount: true },
  });
  const available = roundMoney(
    Number(payment.sale.total) - Number(payment.sale.paidAmount) - Number(pending._sum.amount ?? 0),
  );
  if (Number(payment.amount) > available + 0.005) throw new ClearanceSourceError();
  const updated = await tx.salePayment.updateMany({
    where: { id: payment.id, status: "PENDING" },
    data: { status: "POSTED" },
  });
  if (updated.count === 0) throw new ClearanceSourceError();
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
  if (!sale) throw new ClearanceSourceError();
  if (sale.status === "POSTED") return;
  if (sale.status !== "SUBMITTED") throw new ClearanceSourceError();
  const financeSale = await tx.financeSale.findUnique({
    where: { sourceType_sourceId: { sourceType: "chemical_sale", sourceId: saleId } },
  });
  if (!financeSale || !["SUBMITTED", "POSTED"].includes(financeSale.status)) throw new ClearanceSourceError();
  const total = roundMoney(Number(sale.quantity) * Number(sale.unitPriceTzs));
  if (Math.abs(total - Number(financeSale.total)) > 0.005) throw new ClearanceSourceError();

  const { balances, reservations } = await stockSnapshot(tx, [sale.batchId]);
  const balance = balances.get(sale.batchId) ?? 0;
  const reservedForOthers = Math.max(0, (reservations.get(sale.batchId) ?? 0) - Number(sale.quantity));
  if (Number(sale.quantity) > balance - reservedForOthers + 1e-9) throw new ClearanceSourceError();
  const updated = await tx.chemicalSale.updateMany({
    where: { id: sale.id, status: "SUBMITTED" },
    data: { status: "POSTED" },
  });
  if (updated.count === 0) throw new ClearanceSourceError();

  const existingMovement = await tx.chemicalMovement.findFirst({
    where: { sourceType: "chemical_sale", sourceId: sale.id, type: "SALE" },
    select: { id: true },
  });
  if (!existingMovement) {
    await tx.chemicalMovement.create({
      data: {
        type: "SALE",
        chemicalId: sale.batch.chemicalId,
        batchId: sale.batchId,
        quantity: String(sale.quantity),
        balanceAfter: String(balance - Number(sale.quantity)),
        sourceType: "chemical_sale",
        sourceId: sale.id,
        note: `Sale to ${sale.customerName}`,
        createdById: actorId,
      },
    });
  }
  await tx.financeSale.updateMany({
    where: { id: financeSale.id, status: "SUBMITTED" },
    data: { status: "POSTED", approvedById: actorId, approvedAt: new Date() },
  });
  await postLedgerEntry(tx, {
    entryDate: sale.saleDate,
    direction: "INFLOW",
    category: "SALES",
    amount: total,
    description: `Chemical sale to ${sale.customerName}`,
    sourceType: "chemical_sale",
    sourceId: sale.id,
    createdById: actorId,
  });
}

export async function applyClearedSource(
  tx: Prisma.TransactionClient,
  sourceType: string,
  sourceId: string,
  actorId: string,
) {
  if (sourceType === "sale_payment") return postClearedSalePayment(tx, sourceId, actorId);
  if (sourceType === "chemical_sale") return postClearedChemicalSale(tx, sourceId, actorId);
  if (sourceType === "external_contract") return;

  if (sourceType === "finance_sale") {
    const sale = await tx.financeSale.findUnique({ where: { id: sourceId } });
    if (!sale || sale.sourceType !== null) throw new ClearanceSourceError();
    if (sale.status === "POSTED") return;
    if (sale.status !== "SUBMITTED") throw new ClearanceSourceError();
    const updated = await tx.financeSale.updateMany({
      where: { id: sale.id, status: "SUBMITTED" },
      data: { status: "POSTED", approvedById: actorId, approvedAt: new Date() },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }

  if (sourceType === "expense") {
    const updated = await tx.expense.updateMany({
      where: { id: sourceId, status: "SUBMITTED" },
      data: { status: "APPROVED", approvedById: actorId, approvedAt: new Date() },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }

  if (sourceType === "debt_transaction") {
    const transaction = await tx.debtTransaction.findUnique({ where: { id: sourceId }, include: { account: true } });
    if (!transaction || transaction.status !== "PENDING") throw new ClearanceSourceError();
    if (transaction.type === "REPAYMENT" || transaction.type === "CREDIT") {
      await tx.debtorAccount.update({
        where: { id: transaction.accountId },
        data: { updatedAt: new Date() },
      });
      const available = await debtorRepaymentCapacity(tx, transaction.accountId, transaction.id);
      if (Number(transaction.amount) > available + 0.005) throw new ClearanceSourceError();
    }
    const updated = await tx.debtTransaction.updateMany({
      where: { id: transaction.id, status: "PENDING" },
      data: { status: "APPROVED", decidedById: actorId, decidedAt: new Date() },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    if (transaction.type === "ADVANCE" || transaction.type === "REPAYMENT") {
      await postLedgerEntry(tx, {
        entryDate: transaction.transactionDate,
        direction: transaction.type === "ADVANCE" ? "OUTFLOW" : "INFLOW",
        category: transaction.type === "ADVANCE" ? "MINER_ADVANCE" : "MINER_REPAYMENT",
        amount: Number(transaction.amount),
        description: transaction.type === "ADVANCE"
          ? `Advance issued to ${transaction.account.name}`
          : `Repayment received from ${transaction.account.name}`,
        sourceType: "debt_transaction",
        sourceId: transaction.id,
        createdById: actorId,
      });
    }
    return;
  }

  if (sourceType === "salary_advance") {
    const updated = await tx.salaryAdvance.updateMany({
      where: { id: sourceId, status: "PENDING" },
      data: { status: "APPROVED", decidedById: actorId, decidedAt: new Date() },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }

  if (sourceType === "payroll_run") {
    const updated = await tx.payrollRun.updateMany({
      where: { id: sourceId, status: "SUBMITTED" },
      data: { status: "APPROVED", approvedById: actorId, approvedAt: new Date() },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }

  if (sourceType === "gold_purchase") {
    const purchase = await tx.goldPurchase.findUnique({
      where: { id: sourceId },
      include: { kyc: { select: { legalName: true } } },
    });
    if (!purchase || purchase.status !== "SUBMITTED") throw new ClearanceSourceError();
    const updated = await tx.goldPurchase.updateMany({
      where: { id: purchase.id, status: "SUBMITTED" },
      data: { status: "APPROVED", approvedById: actorId, approvedAt: new Date() },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    await postLedgerEntry(tx, {
      entryDate: purchase.purchaseDate,
      direction: "OUTFLOW",
      category: "GOLD_PURCHASE",
      amount: Number(purchase.netPayable),
      description: `Gold purchase from ${purchase.kyc.legalName}`,
      sourceType: "gold_purchase",
      sourceId: purchase.id,
      createdById: actorId,
    });
    return;
  }

  if (sourceType === "gold_sale") {
    const sale = await tx.goldSale.findUnique({ where: { id: sourceId } });
    if (!sale || sale.status !== "SUBMITTED") throw new ClearanceSourceError();
    await tx.location.update({
      where: { id: sale.locationId },
      data: { updatedAt: new Date() },
    });
    const available = await availableFineAt(tx, sale.locationId, sale.id);
    if (Number(sale.fineWeight) > available + 0.00001) throw new ClearanceSourceError();
    const updated = await tx.goldSale.updateMany({
      where: { id: sale.id, status: "SUBMITTED" },
      data: { status: "APPROVED", approvedById: actorId, approvedAt: new Date() },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    await tx.goldMovement.create({
      data: {
        movedAt: sale.saleDate,
        type: "SALE",
        locationId: sale.locationId,
        saleId: sale.id,
        grossWeight: sale.grossWeight,
        fineWeight: sale.fineWeight,
        purity: sale.purity,
        note: `Sale to ${sale.buyerName}`,
        createdById: actorId,
      },
    });
    await postLedgerEntry(tx, {
      entryDate: sale.saleDate,
      direction: "INFLOW",
      category: "GOLD_SALE",
      amount: Number(sale.totalTzs),
      description: `Gold sale to ${sale.buyerName}`,
      sourceType: "gold_sale",
      sourceId: sale.id,
      createdById: actorId,
    });
    return;
  }

  if (sourceType === "purchase_order") {
    const updated = await tx.purchaseOrder.updateMany({
      where: { id: sourceId, status: "SUBMITTED" },
      data: { status: "APPROVED", approvedById: actorId, approvedAt: new Date() },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }

  if (sourceType === "supplier_invoice") {
    const invoice = await tx.supplierInvoice.findUnique({ where: { id: sourceId } });
    if (!invoice || invoice.status !== "SUBMITTED") throw new ClearanceSourceError();
    const snapshot = await poMatchSnapshot(tx, invoice.poId);
    if (
      !snapshot ||
      snapshot.status !== "APPROVED" ||
      !snapshot.hasPostedReceipt ||
      Number(invoice.amount) > snapshot.receivedValue + 0.005 ||
      Number(invoice.amount) > snapshot.poTotal + 0.005 ||
      snapshot.invoicedSoFar > snapshot.receivedValue + 0.005 ||
      snapshot.invoicedSoFar > snapshot.poTotal + 0.005
    ) {
      throw new ClearanceSourceError();
    }
    const updated = await tx.supplierInvoice.updateMany({
      where: { id: invoice.id, status: "SUBMITTED" },
      data: { status: "APPROVED", approvedById: actorId, approvedAt: new Date() },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }

  throw new ClearanceSourceError();
}

export async function applyRejectedSource(
  tx: Prisma.TransactionClient,
  sourceType: string,
  sourceId: string,
  actorId: string,
  note?: string,
) {
  if (sourceType === "external_contract") return;
  if (sourceType === "sale_payment") {
    const updated = await tx.salePayment.updateMany({
      where: { id: sourceId, status: "PENDING" },
      data: { status: "REJECTED" },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }
  if (sourceType === "chemical_sale") {
    const sale = await tx.chemicalSale.updateMany({
      where: { id: sourceId, status: "SUBMITTED" },
      data: { status: "REJECTED" },
    });
    if (sale.count === 0) throw new ClearanceSourceError();
    await tx.financeSale.updateMany({
      where: { sourceType: "chemical_sale", sourceId, status: "SUBMITTED" },
      data: { status: "REJECTED", approvedById: actorId, approvedAt: new Date(), rejectionNote: note ?? null },
    });
    return;
  }
  if (sourceType === "finance_sale") {
    const updated = await tx.financeSale.updateMany({
      where: { id: sourceId, sourceType: null, status: "SUBMITTED" },
      data: { status: "REJECTED", approvedById: actorId, approvedAt: new Date(), rejectionNote: note ?? null },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }
  if (sourceType === "expense") {
    const updated = await tx.expense.updateMany({
      where: { id: sourceId, status: "SUBMITTED" },
      data: { status: "REJECTED", approvedById: actorId, approvedAt: new Date(), decisionNote: note ?? null },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }
  if (sourceType === "debt_transaction") {
    const updated = await tx.debtTransaction.updateMany({
      where: { id: sourceId, status: "PENDING" },
      data: { status: "REJECTED", decidedById: actorId, decidedAt: new Date(), decisionNote: note ?? null },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }
  if (sourceType === "salary_advance") {
    const updated = await tx.salaryAdvance.updateMany({
      where: { id: sourceId, status: "PENDING" },
      data: { status: "REJECTED", decidedById: actorId, decidedAt: new Date(), decisionNote: note ?? null },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }
  if (sourceType === "payroll_run") {
    const updated = await tx.payrollRun.updateMany({
      where: { id: sourceId, status: "SUBMITTED" },
      data: { status: "DRAFT", decisionNote: note ?? null },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }
  if (sourceType === "gold_purchase") {
    const updated = await tx.goldPurchase.updateMany({
      where: { id: sourceId, status: "SUBMITTED" },
      data: { status: "REJECTED", approvedById: actorId, approvedAt: new Date(), rejectionNote: note ?? null },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }
  if (sourceType === "gold_sale") {
    const updated = await tx.goldSale.updateMany({
      where: { id: sourceId, status: "SUBMITTED" },
      data: { status: "REJECTED", approvedById: actorId, approvedAt: new Date(), rejectionNote: note ?? null },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }
  if (sourceType === "purchase_order") {
    const updated = await tx.purchaseOrder.updateMany({
      where: { id: sourceId, status: "SUBMITTED" },
      data: { status: "REJECTED", approvedById: actorId, approvedAt: new Date(), rejectionNote: note ?? null },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }
  if (sourceType === "supplier_invoice") {
    const updated = await tx.supplierInvoice.updateMany({
      where: { id: sourceId, status: "SUBMITTED" },
      data: { status: "REJECTED", approvedById: actorId, approvedAt: new Date(), rejectionNote: note ?? null },
    });
    if (updated.count === 0) throw new ClearanceSourceError();
    return;
  }
  throw new ClearanceSourceError();
}
