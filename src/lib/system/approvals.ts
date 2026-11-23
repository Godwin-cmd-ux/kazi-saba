import type { SessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { formatTzs } from "@/lib/hr/format";
import { hasPermission } from "@/lib/rbac";
import { adjustmentNumber, issueNumber } from "@/lib/chemicals/format";
import { expenseNumber, payrollNumber, payrollPeriodLabel, salaryAdvanceNumber } from "@/lib/finance/format";
import { kycNumber, purchaseNumber, saleNumber, transferNumber } from "@/lib/gold/format";
import { leaveNumber } from "@/lib/hr/format";
import { purchaseOrderNumber, requisitionNumber, supplierInvoiceNumber } from "@/lib/procurement/format";

export type ApprovalSectionKey =
  | "requisitions"
  | "purchaseOrders"
  | "supplierInvoices"
  | "expenses"
  | "salaryAdvances"
  | "payroll"
  | "leave"
  | "chemicalIssues"
  | "chemicalAdjustments"
  | "kyc"
  | "goldPurchases"
  | "goldSales"
  | "goldTransfers";

export type ApprovalItem = {
  id: string;
  reference: string;
  detail: string;
  requestedBy: string;
  since: Date;
  href: string;
};

export type ApprovalSection = {
  key: ApprovalSectionKey;
  href: string;
  count: number;
  items: ApprovalItem[];
};

const TAKE = 5;

export async function getApprovalSections(
  user: SessionUser,
  localeKey = "en-GB",
): Promise<ApprovalSection[]> {
  const can = (key: string) => hasPermission(user, key);
  const tasks: Promise<ApprovalSection | null>[] = [];

  if (can("procurement.requisitions.approve")) {
    tasks.push(
      (async () => {
        const where = { status: "SUBMITTED" as const };
        const [count, rows] = await Promise.all([
          prisma.requisition.count({ where }),
          prisma.requisition.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: TAKE,
            include: { createdBy: { select: { fullName: true } } },
          }),
        ]);
        return {
          key: "requisitions" as const,
          href: "/procurement/requisitions",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: requisitionNumber(row.seq, row.requestDate),
            detail: `${row.purpose} · ${formatTzs(row.estimatedTotal)}`,
            requestedBy: row.createdBy.fullName,
            since: row.createdAt,
            href: `/procurement/requisitions/${row.id}`,
          })),
        };
      })(),
    );
  }

  if (can("procurement.purchase_orders.approve")) {
    tasks.push(
      (async () => {
        const where = { status: "SUBMITTED" as const };
        const [count, rows] = await Promise.all([
          prisma.purchaseOrder.count({ where }),
          prisma.purchaseOrder.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: TAKE,
            include: {
              supplier: { select: { name: true } },
              createdBy: { select: { fullName: true } },
            },
          }),
        ]);
        return {
          key: "purchaseOrders" as const,
          href: "/procurement/purchase-orders",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: purchaseOrderNumber(row.seq, row.orderDate),
            detail: `${row.supplier.name} · ${formatTzs(row.total)}`,
            requestedBy: row.createdBy.fullName,
            since: row.createdAt,
            href: `/procurement/purchase-orders/${row.id}`,
          })),
        };
      })(),
    );
  }

  if (can("procurement.invoices.approve")) {
    tasks.push(
      (async () => {
        const where = { status: "SUBMITTED" as const };
        const [count, rows] = await Promise.all([
          prisma.supplierInvoice.count({ where }),
          prisma.supplierInvoice.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: TAKE,
            include: {
              supplier: { select: { name: true } },
              submittedBy: { select: { fullName: true } },
            },
          }),
        ]);
        return {
          key: "supplierInvoices" as const,
          href: "/procurement/invoices",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: supplierInvoiceNumber(row.seq),
            detail: `${row.supplier.name} · ${formatTzs(row.amount)}`,
            requestedBy: row.submittedBy.fullName,
            since: row.createdAt,
            href: `/procurement/invoices/${row.id}`,
          })),
        };
      })(),
    );
  }

  if (can("finance.expenses.approve")) {
    tasks.push(
      (async () => {
        const where = { status: "SUBMITTED" as const };
        const [count, rows] = await Promise.all([
          prisma.expense.count({ where }),
          prisma.expense.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: TAKE,
            include: { createdBy: { select: { fullName: true } } },
          }),
        ]);
        return {
          key: "expenses" as const,
          href: "/finance/expenses",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: expenseNumber(row.seq, row.expenseDate),
            detail: `${row.payee} · ${formatTzs(row.amount)}`,
            requestedBy: row.createdBy.fullName,
            since: row.createdAt,
            href: `/finance/expenses/${row.id}`,
          })),
        };
      })(),
    );
  }

  if (can("finance.salary_advances.approve")) {
    tasks.push(
      (async () => {
        const where = { status: "PENDING" as const };
        const [count, rows] = await Promise.all([
          prisma.salaryAdvance.count({ where }),
          prisma.salaryAdvance.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: TAKE,
            include: {
              employee: { select: { fullName: true } },
              createdBy: { select: { fullName: true } },
            },
          }),
        ]);
        return {
          key: "salaryAdvances" as const,
          href: "/finance/salary-advances",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: salaryAdvanceNumber(row.seq, row.requestDate),
            detail: `${row.employee.fullName} · ${formatTzs(row.amount)}`,
            requestedBy: row.createdBy.fullName,
            since: row.createdAt,
            href: `/finance/salary-advances/${row.id}`,
          })),
        };
      })(),
    );
  }

  if (can("finance.payroll.approve")) {
    tasks.push(
      (async () => {
        const where = { status: "SUBMITTED" as const };
        const [count, rows] = await Promise.all([
          prisma.payrollRun.count({ where }),
          prisma.payrollRun.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: TAKE,
            include: {
              createdBy: { select: { fullName: true } },
              _count: { select: { items: true } },
            },
          }),
        ]);
        return {
          key: "payroll" as const,
          href: "/finance/payroll",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: payrollNumber(row.seq, row.year, row.month),
            detail: `${payrollPeriodLabel(row.year, row.month, localeKey)} · ${row._count.items}`,
            requestedBy: row.createdBy.fullName,
            since: row.createdAt,
            href: `/finance/payroll/${row.id}`,
          })),
        };
      })(),
    );
  }

  if (can("management.leave.approve")) {
    tasks.push(
      (async () => {
        const where = { status: "PENDING" as const };
        const [count, rows] = await Promise.all([
          prisma.leaveRequest.count({ where }),
          prisma.leaveRequest.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: TAKE,
            include: {
              employee: { select: { fullName: true } },
              requestedBy: { select: { fullName: true } },
            },
          }),
        ]);
        return {
          key: "leave" as const,
          href: "/management/leave",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: leaveNumber(row.seq, row.startDate),
            detail: `${row.employee.fullName} · ${row.type} · ${row.days}`,
            requestedBy: row.requestedBy.fullName,
            since: row.createdAt,
            href: `/management/leave`,
          })),
        };
      })(),
    );
  }

  if (can("chemical.issues.approve")) {
    tasks.push(
      (async () => {
        const where = { status: "PENDING" as const };
        const [count, rows] = await Promise.all([
          prisma.chemicalIssue.count({ where }),
          prisma.chemicalIssue.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: TAKE,
            include: { requestedBy: { select: { fullName: true } } },
          }),
        ]);
        return {
          key: "chemicalIssues" as const,
          href: "/chemicals/issues",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: issueNumber(row.seq, row.issueDate),
            detail: row.requestedFor,
            requestedBy: row.requestedBy.fullName,
            since: row.createdAt,
            href: `/chemicals/issues/${row.id}`,
          })),
        };
      })(),
    );
  }

  if (can("chemical.adjustments.approve")) {
    tasks.push(
      (async () => {
        const where = { status: "PENDING" as const };
        const [count, rows] = await Promise.all([
          prisma.chemicalAdjustment.count({ where }),
          prisma.chemicalAdjustment.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: TAKE,
            include: {
              requestedBy: { select: { fullName: true } },
              batch: { include: { chemical: { select: { name: true } } } },
            },
          }),
        ]);
        return {
          key: "chemicalAdjustments" as const,
          href: "/chemicals/adjustments",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: adjustmentNumber(row.seq, row.adjustmentDate),
            detail: `${row.batch.chemical.name} · ${row.type} · ${Number(row.quantity.toString())}`,
            requestedBy: row.requestedBy.fullName,
            since: row.createdAt,
            href: `/chemicals/adjustments/${row.id}`,
          })),
        };
      })(),
    );
  }

  if (can("gold.kyc.verify")) {
    tasks.push(
      (async () => {
        const where = { status: "PENDING" as const };
        const [count, rows] = await Promise.all([
          prisma.sellerKyc.count({ where }),
          prisma.sellerKyc.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: TAKE,
            include: { createdBy: { select: { fullName: true } } },
          }),
        ]);
        return {
          key: "kyc" as const,
          href: "/gold/kyc",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: kycNumber(row.seq),
            detail: `${row.legalName} · ${row.riskRating}`,
            requestedBy: row.createdBy.fullName,
            since: row.createdAt,
            href: `/gold/kyc/${row.id}`,
          })),
        };
      })(),
    );
  }

  if (can("gold.purchases.approve")) {
    tasks.push(
      (async () => {
        const where = { status: "SUBMITTED" as const };
        const [count, rows] = await Promise.all([
          prisma.goldPurchase.count({ where }),
          prisma.goldPurchase.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: TAKE,
            include: {
              kyc: { select: { legalName: true } },
              createdBy: { select: { fullName: true } },
            },
          }),
        ]);
        return {
          key: "goldPurchases" as const,
          href: "/gold/purchases",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: purchaseNumber(row.seq, row.purchaseDate),
            detail: `${row.kyc.legalName} · ${formatTzs(row.netPayable)}`,
            requestedBy: row.createdBy.fullName,
            since: row.createdAt,
            href: `/gold/purchases/${row.id}`,
          })),
        };
      })(),
    );
  }

  if (can("gold.sales.approve")) {
    tasks.push(
      (async () => {
        const where = { status: "SUBMITTED" as const };
        const [count, rows] = await Promise.all([
          prisma.goldSale.count({ where }),
          prisma.goldSale.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: TAKE,
            include: { createdBy: { select: { fullName: true } } },
          }),
        ]);
        return {
          key: "goldSales" as const,
          href: "/gold/sales",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: saleNumber(row.seq, row.saleDate),
            detail: `${row.buyerName} · ${formatTzs(row.totalTzs)}`,
            requestedBy: row.createdBy.fullName,
            since: row.createdAt,
            href: `/gold/sales/${row.id}`,
          })),
        };
      })(),
    );
  }

  if (can("gold.transfers.receive")) {
    tasks.push(
      (async () => {
        const where = { status: "IN_TRANSIT" as const };
        const [count, rows] = await Promise.all([
          prisma.goldTransfer.count({ where }),
          prisma.goldTransfer.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: TAKE,
            include: {
              fromLocation: { select: { code: true } },
              toLocation: { select: { code: true } },
              createdBy: { select: { fullName: true } },
            },
          }),
        ]);
        return {
          key: "goldTransfers" as const,
          href: "/gold/transfers",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: transferNumber(row.seq, row.transferDate),
            detail: `${row.fromLocation.code} → ${row.toLocation.code} · ${Number(row.fineWeight.toString())} g`,
            requestedBy: row.createdBy.fullName,
            since: row.createdAt,
            href: `/gold/transfers/${row.id}`,
          })),
        };
      })(),
    );
  }

  const sections = await Promise.all(tasks);
  return sections.filter((section): section is ApprovalSection => section !== null);
}

export function totalPending(sections: ApprovalSection[]): number {
  return sections.reduce((sum, section) => sum + section.count, 0);
}
