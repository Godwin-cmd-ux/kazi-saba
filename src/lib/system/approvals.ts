import type { SessionUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { formatTzs } from "@/lib/hr/format";
import { hasPermission } from "@/lib/rbac";
import { hasDepartmentAccess } from "@/lib/hr/access";
import { adjustmentNumber, issueNumber } from "@/lib/chemicals/format";
import { kycNumber, transferNumber } from "@/lib/gold/format";
import { leaveNumber } from "@/lib/hr/format";
import { requisitionNumber } from "@/lib/procurement/format";

export type ApprovalSectionKey =
  | "financeClearance"
  | "requisitions"
  | "leave"
  | "chemicalIssues"
  | "chemicalAdjustments"
  | "kyc"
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
  itemLimit: number | null = TAKE,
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
            take: itemLimit ?? undefined,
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

  if (hasDepartmentAccess(user, "finance") && can("finance.clearance.view")) {
    tasks.push(
      (async () => {
        const where = { status: "PENDING" as const };
        const [count, rows] = await Promise.all([
          prisma.financeClearance.count({ where }),
          prisma.financeClearance.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: itemLimit ?? undefined,
            include: { requestedBy: { select: { fullName: true } } },
          }),
        ]);
        return {
          key: "financeClearance" as const,
          href: "/finance/clearance",
          count,
          items: rows.map((row) => ({
            id: row.id,
            reference: `FC-${String(row.seq).padStart(5, "0")}`,
            detail: `${row.departmentCode} · ${formatTzs(row.amount)}`,
            requestedBy: row.requestedBy.fullName,
            since: row.createdAt,
            href: `/finance/clearance/${row.id}`,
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
            take: itemLimit ?? undefined,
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
            take: itemLimit ?? undefined,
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
            take: itemLimit ?? undefined,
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
            take: itemLimit ?? undefined,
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

  if (can("gold.transfers.receive")) {
    tasks.push(
      (async () => {
        const where = { status: "IN_TRANSIT" as const };
        const [count, rows] = await Promise.all([
          prisma.goldTransfer.count({ where }),
          prisma.goldTransfer.findMany({
            where,
            orderBy: { createdAt: "asc" },
            take: itemLimit ?? undefined,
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
