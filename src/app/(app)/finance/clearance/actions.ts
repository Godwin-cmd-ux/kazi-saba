"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDictionary } from "@/lib/locale";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { assertDepartmentAccess, canBypassMakerChecker } from "@/lib/hr/access";
import { withSerializable } from "@/lib/finance/ledger";
import { applyClearedSource, applyRejectedSource, ClearanceSourceError } from "@/lib/finance/clearance-workflows";
import type { FinanceActionState } from "@/lib/finance/form-state";
import { decisionReturnPath } from "@/lib/system/approvals";

class ClearanceWorkflowError extends Error {}

async function auditContext() {
  const headerStore = await headers();
  return clientInfoFromHeaders(headerStore).ipAddress;
}

function failure(message: string): FinanceActionState {
  return { status: "error", message };
}

/** Keeps an existing confirmation (approvals uses saved=1) and adds ours. */
function withSaved(path: string, saved: string): string {
  if (/[?&]saved=/.test(path)) return path;
  return `${path}${path.includes("?") ? "&" : "?"}saved=${saved}`;
}

function revalidateClearance(path?: string) {
  revalidatePath("/finance");
  revalidatePath("/finance/clearance");
  revalidatePath("/system/approvals");
  revalidatePath("/finance/transactions");
  revalidatePath("/finance/sales");
  revalidatePath("/finance/expenses");
  revalidatePath("/finance/debts");
  revalidatePath("/finance/miner-advances");
  revalidatePath("/finance/salary-advances");
  revalidatePath("/finance/payroll");
  revalidatePath("/procurement");
  revalidatePath("/procurement/purchase-orders");
  revalidatePath("/procurement/invoices");
  revalidatePath("/gold");
  revalidatePath("/gold/purchases");
  revalidatePath("/gold/sales");
  revalidatePath("/gold/inventory");
  revalidatePath("/gold/register");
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
  const returnTo = decisionReturnPath(formData);
  if (data.decision === "REJECTED" && !data.note) {
    return { status: "error", fieldErrors: { note: [t.finance.clearance.noteRequired] } };
  }

  const clearance = await prisma.financeClearance.findUnique({ where: { id: data.clearanceId } });
  if (!clearance) return failure(t.finance.validation.notFound);
  if (clearance.status !== "PENDING") return failure(t.finance.clearance.alreadyDecided);
  if (clearance.requestedById === user.id && !canBypassMakerChecker(user)) {
    return failure(t.finance.clearance.selfDecision);
  }

  try {
    await withSerializable(async (tx) => {
      const current = await tx.financeClearance.findUnique({ where: { id: clearance.id } });
      if (!current || current.status !== "PENDING") throw new ClearanceWorkflowError(t.finance.clearance.alreadyDecided);
      if (current.requestedById === user.id && !canBypassMakerChecker(user)) {
        throw new ClearanceWorkflowError(t.finance.clearance.selfDecision);
      }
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

      if (data.decision === "CLEARED") {
        await applyClearedSource(tx, current.sourceType, current.sourceId, user.id);
      } else {
        await applyRejectedSource(tx, current.sourceType, current.sourceId, user.id, data.note);
      }
    });
  } catch (error) {
    if (error instanceof ClearanceSourceError) return failure(t.finance.clearance.postFailed);
    if (error instanceof ClearanceWorkflowError) return failure(error.message);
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
  const saved = data.decision === "CLEARED" ? "cleared" : "rejected";
  redirect(returnTo ? withSaved(returnTo, saved) : `/finance/clearance?saved=${saved}`);
}
