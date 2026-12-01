import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import { hasSuperAdminRole } from "@/lib/roles";
import { canUseEmployeeWorkflows } from "@/lib/hr/access";
import { OTHER_DEPARTMENT_CODE } from "@/lib/hr/departments";
import { inclusiveDays, todayUtc } from "@/lib/hr/format";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { serializeRow } from "./models";
import { readableSelectFor, resourceDefinition, writableFieldsFor } from "./resources";

type Validate = (
  definition: NonNullable<ReturnType<typeof resourceDefinition>>,
  payload: unknown,
  mode: "CREATE" | "UPDATE",
) => { ok: true; data: Record<string, unknown> } | { ok: false; code: string; error: string };

const LEAVE_STATUSES = ["PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const;
const PERFORMANCE_STATUSES = ["DRAFT", "SUBMITTED", "REVIEWED", "APPROVED", "RETURNED"] as const;
const REVIEW_STATUSES = ["REVIEWED", "RETURNED"] as const;

function pickWritable(
  definition: NonNullable<ReturnType<typeof resourceDefinition>>,
  payload: unknown,
): unknown {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return payload;
  const allowed = new Set(writableFieldsFor(definition));
  return Object.fromEntries(
    Object.entries(payload as Record<string, unknown>).filter(
      ([key, value]) => key === "id" || (allowed.has(key) && value !== undefined),
    ),
  );
}

function rejected(operation: DesktopOperation, code: string, error: string): DesktopOperationResult {
  return { id: operation.id, status: "rejected", error, code };
}

function applied(
  operation: DesktopOperation,
  record: Record<string, unknown> | null,
): DesktopOperationResult {
  return { id: operation.id, status: "applied", record };
}

function mapError(operation: DesktopOperation, error: unknown): DesktopOperationResult {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return rejected(operation, "UNIQUE_VIOLATION", "A record with the same unique value already exists.");
    }
    if (error.code === "P2003") {
      return rejected(operation, "FOREIGN_KEY_VIOLATION", "A related record is missing.");
    }
    if (error.code === "P2025") {
      return rejected(operation, "NOT_FOUND", "The record no longer exists in the cloud database.");
    }
  }
  console.error("[desktop-sync] leave/performance write failed", error);
  return { id: operation.id, status: "retry", error: "The server could not apply this change yet" };
}

function isSuperAdmin(user: SessionUser): boolean {
  return hasSuperAdminRole(user.roles.map((role) => role.key));
}

function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(
    JSON.stringify(value, (_key, item) => (item instanceof Date ? item.toISOString() : item)),
  ) as Prisma.InputJsonValue;
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function dateOf(value: unknown): Date | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isFutureDate(value: Date): boolean {
  const today = todayUtc();
  return value.getTime() > today.getTime();
}

async function readableLeave(user: SessionUser, id: string): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition("LeaveRequest");
  if (!definition) return null;
  const row = await prisma.leaveRequest.findUnique({
    where: { id },
    select: readableSelectFor(user, definition),
  });
  return row ? serializeRow("LeaveRequest", row as unknown as Record<string, unknown>) : null;
}

async function readablePerformance(
  user: SessionUser,
  id: string,
): Promise<Record<string, unknown> | null> {
  const definition = resourceDefinition("DailyPerformanceReport");
  if (!definition) return null;
  const row = await prisma.dailyPerformanceReport.findUnique({
    where: { id },
    select: readableSelectFor(user, definition),
  });
  return row ? serializeRow("DailyPerformanceReport", row as unknown as Record<string, unknown>) : null;
}

// ---------------------------------------------------------------------------
// Leave requests
// ---------------------------------------------------------------------------

async function applyLeaveCreate(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("LeaveRequest");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Leave request writes are unavailable.");
  }
  const validation = validate(definition, pickWritable(definition, operation.payload), "CREATE");
  if (!validation.ok) return rejected(operation, validation.code, validation.error);
  const data = validation.data;

  const existing = await prisma.leaveRequest.findUnique({ where: { id: operation.recordId } });
  if (existing) return applied(operation, await readableLeave(user, existing.id));

  const employeeId = textOf(data.employeeId);
  if (!employeeId) return rejected(operation, "VALIDATION", "Select an employee.");
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    include: { department: true },
  });
  if (!employee || employee.status !== "ACTIVE") {
    return rejected(operation, "VALIDATION", "Leave can only be requested for active employees.");
  }

  const selfService = employee.id === user.employee?.id;
  if (selfService) {
    if (!hasPermission(user, "workflows.leave.create") || !canUseEmployeeWorkflows(user)) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to request leave for yourself.");
    }
  } else {
    if (!hasPermission(user, "management.leave.request")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to request leave.");
    }
    if (employee.department.code !== OTHER_DEPARTMENT_CODE) {
      return rejected(
        operation,
        "DEPARTMENT_SCOPE",
        "Management leave requests are limited to employees of the Other department.",
      );
    }
  }

  const startDate = dateOf(data.startDate);
  const endDate = dateOf(data.endDate);
  if (!startDate || !endDate) {
    return rejected(operation, "VALIDATION", "Enter valid leave dates.");
  }
  if (endDate.getTime() < startDate.getTime()) {
    return rejected(operation, "VALIDATION", "The end date cannot be before the start date.");
  }

  const requestedStatus = textOf(data.status) || "PENDING";
  if (!LEAVE_STATUSES.includes(requestedStatus as (typeof LEAVE_STATUSES)[number])) {
    return rejected(operation, "VALIDATION", "Select a valid leave status.");
  }
  if (requestedStatus === "CANCELLED") {
    return rejected(operation, "VALIDATION", "Leave requests cannot be created cancelled.");
  }

  // A request created offline may already carry its decision because the
  // outbox coalesces the create and the decision into one CREATE operation.
  const decided = requestedStatus === "APPROVED" || requestedStatus === "REJECTED";
  const decisionNote = textOf(data.decisionNote);
  if (decided) {
    if (!hasPermission(user, "management.leave.approve")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to decide leave requests.");
    }
    if (selfService && !isSuperAdmin(user)) {
      return rejected(operation, "SELF_APPROVAL", "You cannot decide a leave request you submitted.");
    }
    if (requestedStatus === "REJECTED" && decisionNote.length < 3) {
      return rejected(operation, "VALIDATION", "Enter the decision note.");
    }
  }

  try {
    const created = await prisma.leaveRequest.create({
      data: {
        id: operation.recordId,
        employeeId: employee.id,
        departmentId: employee.departmentId,
        submittedAt: new Date(),
        type: data.type as never,
        startDate,
        endDate,
        days: inclusiveDays(startDate, endDate),
        reason: textOf(data.reason) || null,
        status: requestedStatus as never,
        requestedById: user.id,
        ...(decided
          ? { decidedById: user.id, decidedAt: new Date(), decisionNote: decisionNote || null }
          : {}),
      },
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: selfService ? "workflows.leave.requested" : "hr.leave.requested",
      module: selfService ? "workflows" : "management",
      entityType: "LeaveRequest",
      entityId: created.id,
      description: `Leave request recorded for ${employee.fullName} from desktop synchronization`,
      newValue: jsonValue({
        type: created.type,
        startDate,
        endDate,
        days: created.days,
        status: created.status,
      }),
    });
    return applied(operation, await readableLeave(user, created.id));
  } catch (error) {
    return mapError(operation, error);
  }
}

async function applyLeaveUpdate(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("LeaveRequest");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Leave request writes are unavailable.");
  }
  const validation = validate(definition, pickWritable(definition, operation.payload), "UPDATE");
  if (!validation.ok) return rejected(operation, validation.code, validation.error);
  const data = validation.data;

  const existing = await prisma.leaveRequest.findUnique({ where: { id: operation.recordId } });
  if (!existing) {
    return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
  }
  if (operation.baseVersion && existing.updatedAt.toISOString() !== operation.baseVersion) {
    return {
      id: operation.id,
      status: "conflict",
      record: await readableLeave(user, existing.id),
      code: "VERSION_MISMATCH",
      error: "The cloud leave request changed after this desktop edited it",
    };
  }
  if (existing.status !== "PENDING") {
    return rejected(operation, "ALREADY_DECIDED", "This leave request has already been decided.");
  }
  if (!hasPermission(user, "management.leave.approve")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to decide leave requests.");
  }
  if (existing.requestedById === user.id && !isSuperAdmin(user)) {
    return rejected(operation, "SELF_APPROVAL", "You cannot decide a leave request you submitted.");
  }

  const status = textOf(data.status);
  if (status !== "APPROVED" && status !== "REJECTED") {
    return rejected(operation, "VALIDATION", "Select a valid leave decision.");
  }
  const note = textOf(data.decisionNote);
  if (status === "REJECTED" && note.length < 3) {
    return rejected(operation, "VALIDATION", "Enter the decision note.");
  }

  try {
    const updated = await prisma.leaveRequest.updateMany({
      where: { id: existing.id, status: "PENDING" },
      data: {
        status,
        decidedById: user.id,
        decidedAt: new Date(),
        decisionNote: note || null,
      },
    });
    if (updated.count === 0) {
      return rejected(operation, "ALREADY_DECIDED", "This leave request has already been decided.");
    }

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: status === "APPROVED" ? "hr.leave.approve" : "hr.leave.reject",
      module: "management",
      entityType: "LeaveRequest",
      entityId: existing.id,
      description: `Leave request decided from desktop synchronization`,
      oldValue: jsonValue({ status: existing.status }),
      newValue: jsonValue({ status, note: note || null }),
    });
    return applied(operation, await readableLeave(user, existing.id));
  } catch (error) {
    return mapError(operation, error);
  }
}

// ---------------------------------------------------------------------------
// Daily performance reports
// ---------------------------------------------------------------------------

async function applyPerformanceCreate(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("DailyPerformanceReport");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Performance writes are unavailable.");
  }
  const validation = validate(definition, pickWritable(definition, operation.payload), "CREATE");
  if (!validation.ok) return rejected(operation, validation.code, validation.error);
  const data = validation.data;

  const existing = await prisma.dailyPerformanceReport.findUnique({
    where: { id: operation.recordId },
  });
  if (existing) return applied(operation, await readablePerformance(user, existing.id));

  const employeeId = textOf(data.employeeId);
  if (!employeeId) return rejected(operation, "VALIDATION", "Select an employee.");
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    include: { department: true },
  });
  if (!employee || employee.status !== "ACTIVE") {
    return rejected(operation, "VALIDATION", "Daily performance can only be recorded for active employees.");
  }

  const selfService = employee.id === user.employee?.id;
  if (selfService) {
    if (!hasPermission(user, "workflows.performance.submit") || !canUseEmployeeWorkflows(user)) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to submit your daily performance.");
    }
  } else {
    if (!hasPermission(user, "management.performance.submit")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to record daily performance.");
    }
    if (employee.department.code !== OTHER_DEPARTMENT_CODE) {
      return rejected(
        operation,
        "DEPARTMENT_SCOPE",
        "Management performance reports are limited to employees of the Other department.",
      );
    }
  }

  const reportDate = dateOf(data.reportDate);
  if (!reportDate) return rejected(operation, "VALIDATION", "Enter a valid report date.");
  if (isFutureDate(reportDate)) {
    return rejected(operation, "VALIDATION", "The report date cannot be in the future.");
  }
  const workCompleted = textOf(data.workCompleted);
  if (workCompleted.length < 5) {
    return rejected(operation, "VALIDATION", "Describe the work completed.");
  }

  const status = textOf(data.status) || "DRAFT";
  if (!["DRAFT", "SUBMITTED"].includes(status)) {
    return rejected(operation, "VALIDATION", "Select a valid report status.");
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const report = await tx.dailyPerformanceReport.create({
        data: {
          id: operation.recordId,
          employeeId: employee.id,
          departmentId: employee.departmentId,
          reportDate,
          workCompleted,
          activities: textOf(data.activities) || null,
          achievements: textOf(data.achievements) || null,
          challenges: textOf(data.challenges) || null,
          status: status as never,
          submittedById: user.id,
          submittedAt: status === "SUBMITTED" ? new Date() : null,
        },
      });
      if (status === "SUBMITTED") {
        await tx.performanceReviewEvent.create({
          data: {
            reportId: report.id,
            actorId: user.id,
            action: "SUBMITTED",
            fromStatus: "DRAFT",
            toStatus: "SUBMITTED",
          },
        });
      }
      return report;
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: selfService
        ? status === "SUBMITTED"
          ? "workflows.performance.submitted"
          : "workflows.performance.updated"
        : status === "SUBMITTED"
          ? "hr.performance.submitted"
          : "hr.performance.drafted",
      module: selfService ? "workflows" : "management",
      entityType: "DailyPerformanceReport",
      entityId: created.id,
      description: `${status === "SUBMITTED" ? "Submitted" : "Saved"} daily performance for ${employee.fullName} from desktop synchronization`,
      newValue: jsonValue({ status: created.status, employeeId: employee.id, reportDate }),
    });
    return applied(operation, await readablePerformance(user, created.id));
  } catch (error) {
    return mapError(operation, error);
  }
}

async function applyPerformanceUpdate(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("DailyPerformanceReport");
  if (!definition?.write) {
    return rejected(operation, "READ_ONLY_RESOURCE", "Performance writes are unavailable.");
  }
  const validation = validate(definition, pickWritable(definition, operation.payload), "UPDATE");
  if (!validation.ok) return rejected(operation, validation.code, validation.error);
  const data = validation.data;

  const existing = await prisma.dailyPerformanceReport.findUnique({
    where: { id: operation.recordId },
    include: { employee: { select: { id: true, status: true, fullName: true } } },
  });
  if (!existing) {
    return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" };
  }
  if (operation.baseVersion && existing.updatedAt.toISOString() !== operation.baseVersion) {
    return {
      id: operation.id,
      status: "conflict",
      record: await readablePerformance(user, existing.id),
      code: "VERSION_MISMATCH",
      error: "The cloud performance report changed after this desktop edited it",
    };
  }

  const nextStatus = textOf(data.status);
  if (nextStatus && !PERFORMANCE_STATUSES.includes(nextStatus as (typeof PERFORMANCE_STATUSES)[number])) {
    return rejected(operation, "VALIDATION", "Select a valid report status.");
  }

  try {
    if (REVIEW_STATUSES.includes(nextStatus as (typeof REVIEW_STATUSES)[number])) {
      if (!hasPermission(user, "management.performance.review")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to review daily performance.");
      }
      if (existing.submittedById === user.id) {
        return rejected(operation, "SELF_REVIEW", "You cannot review a report you submitted.");
      }
      if (existing.status !== "SUBMITTED") {
        return rejected(operation, "NOT_SUBMITTED", "Only submitted reports can be reviewed.");
      }
      const comment = textOf(data.managementComment);
      if (nextStatus === "RETURNED" && comment.length < 3) {
        return rejected(operation, "VALIDATION", "Enter the reason for returning the report.");
      }

      await prisma.$transaction(async (tx) => {
        await tx.dailyPerformanceReport.update({
          where: { id: existing.id },
          data: {
            status: nextStatus as never,
            reviewedById: user.id,
            reviewedAt: new Date(),
            managementComment: comment || existing.managementComment,
          },
        });
        await tx.performanceReviewEvent.create({
          data: {
            reportId: existing.id,
            actorId: user.id,
            action: nextStatus === "REVIEWED" ? "REVIEWED" : "RETURNED",
            fromStatus: existing.status,
            toStatus: nextStatus as never,
            comment: comment || null,
          },
        });
      });

      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: `hr.performance.${nextStatus === "REVIEWED" ? "review" : "return"}`,
        module: "management",
        entityType: "DailyPerformanceReport",
        entityId: existing.id,
        description: `Performance report reviewed from desktop synchronization`,
        oldValue: jsonValue({ status: existing.status }),
        newValue: jsonValue({ status: nextStatus, comment: comment || null }),
      });
      return applied(operation, await readablePerformance(user, existing.id));
    }

    // Draft/submission edits belong to the user who submitted the report.
    if (existing.submittedById !== user.id) {
      return rejected(operation, "FORBIDDEN", "You can only edit reports you submitted.");
    }
    const selfService = user.employee?.id === existing.employeeId;
    if (
      selfService
        ? !hasPermission(user, "workflows.performance.submit")
        : !hasPermission(user, "management.performance.submit")
    ) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to edit this report.");
    }
    if (existing.status !== "DRAFT" && existing.status !== "RETURNED") {
      return rejected(operation, "NOT_EDITABLE", "Only draft or returned reports can be edited.");
    }
    if (existing.status === "RETURNED" && nextStatus !== "SUBMITTED") {
      return rejected(operation, "RESUBMIT_REQUIRED", "Returned reports must be resubmitted.");
    }
    if (!existing.employee || existing.employee.status !== "ACTIVE") {
      return rejected(operation, "VALIDATION", "Daily performance can only be recorded for active employees.");
    }

    const reportDate = dateOf(data.reportDate ?? existing.reportDate);
    if (!reportDate) return rejected(operation, "VALIDATION", "Enter a valid report date.");
    if (isFutureDate(reportDate)) {
      return rejected(operation, "VALIDATION", "The report date cannot be in the future.");
    }
    const workCompleted =
      data.workCompleted === undefined ? existing.workCompleted : textOf(data.workCompleted);
    if (workCompleted.length < 5) {
      return rejected(operation, "VALIDATION", "Describe the work completed.");
    }

    const submitting = nextStatus === "SUBMITTED";

    await prisma.$transaction(async (tx) => {
      await tx.dailyPerformanceReport.update({
        where: { id: existing.id },
        data: {
          employeeId: existing.employeeId,
          reportDate,
          workCompleted,
          activities: data.activities === undefined ? existing.activities : textOf(data.activities) || null,
          achievements:
            data.achievements === undefined ? existing.achievements : textOf(data.achievements) || null,
          challenges: data.challenges === undefined ? existing.challenges : textOf(data.challenges) || null,
          ...(submitting
            ? {
                status: "SUBMITTED" as const,
                submittedAt: new Date(),
                ...(existing.status === "RETURNED"
                  ? { reviewedById: null, reviewedAt: null, managementComment: null }
                  : {}),
              }
            : {}),
        },
      });
      if (submitting) {
        await tx.performanceReviewEvent.create({
          data: {
            reportId: existing.id,
            actorId: user.id,
            action: existing.status === "RETURNED" ? "RESUBMITTED" : "SUBMITTED",
            fromStatus: existing.status,
            toStatus: "SUBMITTED",
          },
        });
      }
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: submitting
        ? selfService
          ? "workflows.performance.submitted"
          : "hr.performance.submitted"
        : selfService
          ? "workflows.performance.updated"
          : "hr.performance.drafted",
      module: selfService ? "workflows" : "management",
      entityType: "DailyPerformanceReport",
      entityId: existing.id,
      description: `${submitting ? "Submitted" : "Saved"} daily performance from desktop synchronization`,
      oldValue: jsonValue({ status: existing.status }),
      newValue: jsonValue({ status: submitting ? "SUBMITTED" : existing.status, reportDate }),
    });
    return applied(operation, await readablePerformance(user, existing.id));
  } catch (error) {
    return mapError(operation, error);
  }
}

/** Applies leave request and daily performance business rules for desktop writes. */
export function applyLeavePerformanceOperation(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  if (operation.type === "DELETE") {
    return Promise.resolve(
      rejected(operation, "DELETE_NOT_SUPPORTED", "Leave and performance records are not deleted."),
    );
  }
  if (operation.resource === "LeaveRequest") {
    if (operation.type === "CREATE") return applyLeaveCreate(user, operation, validate);
    return applyLeaveUpdate(user, operation, validate);
  }
  if (operation.resource === "DailyPerformanceReport") {
    if (operation.type === "CREATE") return applyPerformanceCreate(user, operation, validate);
    return applyPerformanceUpdate(user, operation, validate);
  }
  return Promise.resolve(rejected(operation, "UNKNOWN_RESOURCE", "Unknown resource."));
}
