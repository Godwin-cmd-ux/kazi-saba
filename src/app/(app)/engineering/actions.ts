"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Dictionary } from "@/i18n";
import { getDictionary } from "@/lib/locale";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import { assertDepartmentAccess, canBypassMakerChecker } from "@/lib/hr/access";
import type { EngActionState } from "@/lib/engineering/form-state";
import { parseDateInput, todayUtc } from "@/lib/hr/format";
import { elutionHours, elutionJobDate, parseElutionDateTime, workOrderNumber } from "@/lib/engineering/format";
import { roundMoney } from "@/lib/finance/format";
import { ensureFinanceClearance } from "@/lib/finance/clearance";
import { withSerializable } from "@/lib/finance/ledger";

const MACHINE_CATEGORIES = [
  "ELUTION_PLANT",
  "CRUSHER",
  "MILL",
  "CONCENTRATOR",
  "GENERATOR",
  "VEHICLE",
  "OTHER",
] as const;
const MACHINE_STATUSES = ["OPERATIONAL", "UNDER_MAINTENANCE", "OUT_OF_SERVICE", "RETIRED"] as const;
const SHIFT_TYPES = ["DAY", "NIGHT"] as const;
const SAFETY_TYPES = ["ROUTINE", "HAZARD", "INCIDENT"] as const;
const RISK_LEVELS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
const CODE_PATTERN = /^[A-Z0-9-]{3,20}$/;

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

function optionalNumberValue(formData: FormData, key: string): number | undefined {
  const raw = text(formData, key);
  return raw.length > 0 ? Number(raw) : undefined;
}

function denied(t: Dictionary): EngActionState {
  return { status: "error", message: t.engineering.validation.notAllowed };
}

function toFieldErrors(error: z.ZodError): EngActionState {
  return { status: "error", fieldErrors: error.flatten().fieldErrors };
}

async function auditContext() {
  const headerStore = await headers();
  return clientInfoFromHeaders(headerStore).ipAddress;
}

function revalidateEngineering(path?: string) {
  revalidatePath("/engineering");
  revalidatePath("/engineering/machinery");
  revalidatePath("/dashboard");
  if (path) revalidatePath(path);
}

const requiredDate = (t: Dictionary) =>
  z.custom<Date>((value) => value instanceof Date, { message: t.engineering.validation.dateInvalid });
const dateInput = (formData: FormData, key: string) => parseDateInput(formData.get(key));
const timestampInput = (formData: FormData, key: string) => parseElutionDateTime(formData.get(key));

export async function createMachineAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "engineering");
  const { t } = await getDictionary();
  if (!hasPermission(user, "engineering.machinery.create")) return denied(t);

  const schema = z.object({
    code: z.string().trim().toUpperCase().regex(CODE_PATTERN, t.engineering.validation.code),
    name: z.string().trim().min(3, t.engineering.validation.nameMin).max(120),
    category: z.enum(MACHINE_CATEGORIES),
    location: z.string().trim().max(120).optional(),
    status: z.enum(MACHINE_STATUSES),
    commissionedAt: z.date().nullable().optional(),
    notes: z.string().trim().max(2000).optional(),
  });

  const parsed = schema.safeParse({
    code: text(formData, "code"),
    name: text(formData, "name"),
    category: text(formData, "category") || "OTHER",
    location: optionalText(formData, "location"),
    status: text(formData, "status") || "OPERATIONAL",
    commissionedAt: dateInput(formData, "commissionedAt"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  const existing = await prisma.machine.findUnique({ where: { code: data.code } });
  if (existing) {
    return { status: "error", fieldErrors: { code: [t.engineering.validation.codeTaken] } };
  }

  const duplicateName = await prisma.machine.findFirst({
    where: { name: { equals: data.name, mode: "insensitive" } },
    select: { id: true },
  });
  if (duplicateName) {
    return {
      status: "error",
      message: t.common.duplicateEntity,
      fieldErrors: { name: [t.common.duplicateEntity] },
    };
  }

  const machine = await prisma.machine.create({
    data: {
      ...data,
      createdById: user.id,
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "engineering.machine.create",
    module: "engineering",
    entityType: "Machine",
    entityId: machine.id,
    description: `Registered machine ${machine.code} · ${machine.name}`,
    newValue: { code: machine.code, name: machine.name, category: machine.category, status: machine.status },
    ipAddress: await auditContext(),
  });

  revalidateEngineering();
  redirect(`/engineering/machinery/${machine.id}?saved=created`);
}

export async function updateMachineStatusAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "engineering");
  const { t } = await getDictionary();
  if (!hasPermission(user, "engineering.machinery.create")) return denied(t);

  const machineId = text(formData, "machineId");
  const status = text(formData, "status");
  if (!MACHINE_STATUSES.includes(status as (typeof MACHINE_STATUSES)[number])) {
    return { status: "error", message: t.engineering.validation.invalidTransition };
  }

  const machine = await prisma.machine.findUnique({ where: { id: machineId } });
  if (!machine) return { status: "error", message: t.engineering.validation.notFound };
  if (machine.status === status) {
    redirect(`/engineering/machinery/${machine.id}`);
  }

  const updated = await prisma.machine.update({
    where: { id: machine.id },
    data: { status: status as (typeof MACHINE_STATUSES)[number] },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "engineering.machine.status",
    module: "engineering",
    entityType: "Machine",
    entityId: machine.id,
    description: `Machine ${machine.code} status changed to ${status}`,
    oldValue: { status: machine.status },
    newValue: { status: updated.status },
    ipAddress: await auditContext(),
  });

  revalidateEngineering(`/engineering/machinery/${machine.id}`);
  redirect(`/engineering/machinery/${machine.id}?saved=status`);
}

export async function createElutionJobAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "engineering");
  const { t } = await getDictionary();
  if (!hasPermission(user, "engineering.elution.create")) return denied(t);

  const schema = z.object({
    startedAt: z.custom<Date>((value) => value instanceof Date && !Number.isNaN(value.getTime()), { message: t.engineering.validation.dateTimeRequired }),
    endedAt: z.custom<Date>((value) => value instanceof Date && !Number.isNaN(value.getTime()), { message: t.engineering.validation.dateTimeRequired }),
    responsibleEmployeeId: z.string().min(1, t.engineering.validation.employeeRequired),
    customerName: z.string().trim().min(2, t.engineering.validation.required).max(120),
    customerContact: z.string().trim().max(80).optional(),
    machineId: z.string().min(1, t.engineering.validation.machineRequired),
    estimatedProduct: z.number().positive(t.engineering.validation.positive).max(1_000_000),
    notes: z.string().trim().max(2000).optional(),
  });

  const parsed = schema.safeParse({
    startedAt: timestampInput(formData, "startedAt"),
    endedAt: timestampInput(formData, "endedAt"),
    responsibleEmployeeId: text(formData, "responsibleEmployeeId"),
    customerName: text(formData, "customerName"),
    customerContact: optionalText(formData, "customerContact"),
    machineId: text(formData, "machineId"),
    estimatedProduct: numberValue(formData, "estimatedProduct"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  if (data.endedAt <= data.startedAt) {
    return { status: "error", fieldErrors: { endedAt: [t.engineering.validation.endAfterStart] } };
  }
  const [machine, responsible] = await Promise.all([
    prisma.machine.findUnique({ where: { id: data.machineId } }),
    prisma.employee.findUnique({ where: { id: data.responsibleEmployeeId }, select: { id: true, status: true } }),
  ]);
  if (!machine) {
    return { status: "error", fieldErrors: { machineId: [t.engineering.validation.machineRequired] } };
  }
  if (!responsible || responsible.status !== "ACTIVE") {
    return { status: "error", fieldErrors: { responsibleEmployeeId: [t.engineering.validation.employeeRequired] } };
  }

  const job = await prisma.elutionJob.create({
    data: {
      jobDate: elutionJobDate(data.startedAt),
      startedAt: data.startedAt,
      endedAt: data.endedAt,
      totalHours: String(elutionHours(data.startedAt, data.endedAt)),
      responsibleEmployeeId: data.responsibleEmployeeId,
      customerName: data.customerName,
      customerContact: data.customerContact,
      machineId: data.machineId,
      estimatedProduct: String(data.estimatedProduct),
      notes: data.notes,
      createdById: user.id,
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "engineering.elution.create",
    module: "engineering",
    entityType: "ElutionJob",
    entityId: job.id,
    description: `Recorded elution job for ${job.customerName} on ${machine.code} (estimate only)`,
    newValue: {
      machine: machine.code,
      estimatedProduct: String(job.estimatedProduct),
      startedAt: job.startedAt?.toISOString(),
      endedAt: job.endedAt?.toISOString(),
      totalHours: String(job.totalHours),
      responsibleEmployeeId: job.responsibleEmployeeId,
    },
    ipAddress: await auditContext(),
  });

  revalidateEngineering("/engineering/elution");
  redirect(`/engineering/elution/${job.id}?saved=created`);
}

export async function verifyElutionJobAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "engineering");
  const { t } = await getDictionary();
  if (!hasPermission(user, "engineering.elution.verify")) return denied(t);

  const jobId = text(formData, "jobId");
  const schema = z.object({
    actualVerifiedOutput: z.number().positive(t.engineering.validation.positive).max(1_000_000),
    verificationNote: z.string().trim().max(1000).optional(),
  });
  const parsed = schema.safeParse({
    actualVerifiedOutput: numberValue(formData, "actualVerifiedOutput"),
    verificationNote: optionalText(formData, "verificationNote"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);

  const job = await prisma.elutionJob.findUnique({ where: { id: jobId } });
  if (!job) return { status: "error", message: t.engineering.validation.notFound };
  if (job.status !== "ESTIMATED") return { status: "error", message: t.engineering.validation.alreadyVerified };

  const updated = await prisma.elutionJob.update({
    where: { id: job.id },
    data: {
      actualVerifiedOutput: String(parsed.data.actualVerifiedOutput),
      verificationNote: parsed.data.verificationNote,
      status: "VERIFIED",
      verifiedAt: new Date(),
      verifiedById: user.id,
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "engineering.elution.verify",
    module: "engineering",
    entityType: "ElutionJob",
    entityId: job.id,
    description: `Verified elution output for ${job.customerName}`,
    oldValue: { estimatedProduct: String(job.estimatedProduct) },
    newValue: { actualVerifiedOutput: String(updated.actualVerifiedOutput) },
    ipAddress: await auditContext(),
  });

  revalidateEngineering("/engineering/elution");
  redirect(`/engineering/elution/${job.id}?saved=verified`);
}

export async function createProductionReportAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "engineering");
  const { t } = await getDictionary();
  if (!hasPermission(user, "engineering.production.create")) return denied(t);

  const schema = z.object({
    reportDate: requiredDate(t),
    shift: z.enum(SHIFT_TYPES),
    machineId: z.string().optional(),
    tonsMilled: z.number().positive(t.engineering.validation.positive).max(100_000),
    headGrade: z.number().nonnegative(t.engineering.validation.numberInvalid).max(10_000).optional(),
    recoveryPct: z.number().min(0, t.engineering.validation.percentage).max(100, t.engineering.validation.percentage).optional(),
    goldProduced: z.number().positive(t.engineering.validation.positive).max(1_000_000),
    tailingsGrade: z.number().nonnegative(t.engineering.validation.numberInvalid).max(10_000).optional(),
    notes: z.string().trim().max(2000).optional(),
  });

  const parsed = schema.safeParse({
    reportDate: dateInput(formData, "reportDate"),
    shift: text(formData, "shift") || "DAY",
    machineId: optionalText(formData, "machineId"),
    tonsMilled: numberValue(formData, "tonsMilled"),
    headGrade: optionalNumberValue(formData, "headGrade"),
    recoveryPct: optionalNumberValue(formData, "recoveryPct"),
    goldProduced: numberValue(formData, "goldProduced"),
    tailingsGrade: optionalNumberValue(formData, "tailingsGrade"),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  if (data.machineId) {
    const machine = await prisma.machine.findUnique({ where: { id: data.machineId } });
    if (!machine) {
      return { status: "error", fieldErrors: { machineId: [t.engineering.validation.machineRequired] } };
    }
  }

  const report = await prisma.productionReport.create({
    data: {
      reportDate: data.reportDate,
      shift: data.shift,
      machineId: data.machineId,
      tonsMilled: String(data.tonsMilled),
      headGrade: String(data.headGrade ?? 0),
      recoveryPct: String(data.recoveryPct ?? 0),
      goldProduced: String(data.goldProduced),
      tailingsGrade: data.tailingsGrade !== undefined ? String(data.tailingsGrade) : undefined,
      notes: data.notes,
      createdById: user.id,
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "engineering.production.create",
    module: "engineering",
    entityType: "ProductionReport",
    entityId: report.id,
    description: `Production report submitted: ${data.tonsMilled} t milled, ${data.goldProduced} g produced`,
    newValue: {
      tonsMilled: String(report.tonsMilled),
      recoveryPct: String(report.recoveryPct),
      headGrade: String(report.headGrade),
      goldProduced: String(report.goldProduced),
    },
    ipAddress: await auditContext(),
  });

  revalidateEngineering("/engineering/production");
  redirect(`/engineering/production?saved=created`);
}

export async function createSafetyInspectionAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "engineering");
  const { t } = await getDictionary();
  if (!hasPermission(user, "engineering.safety.create")) return denied(t);

  const schema = z.object({
    inspectionDate: requiredDate(t),
    machineId: z.string().optional(),
    area: z.string().trim().min(3, t.engineering.validation.nameMin).max(120),
    inspectionType: z.enum(SAFETY_TYPES),
    riskLevel: z.enum(RISK_LEVELS),
    findings: z.string().trim().min(3, t.engineering.validation.nameMin).max(4000),
    correctiveAction: z.string().trim().max(4000).optional(),
  });

  const parsed = schema.safeParse({
    inspectionDate: dateInput(formData, "inspectionDate"),
    machineId: optionalText(formData, "machineId"),
    area: text(formData, "area"),
    inspectionType: text(formData, "inspectionType") || "ROUTINE",
    riskLevel: text(formData, "riskLevel") || "LOW",
    findings: text(formData, "findings"),
    correctiveAction: optionalText(formData, "correctiveAction"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  if (data.machineId) {
    const machine = await prisma.machine.findUnique({ where: { id: data.machineId } });
    if (!machine) {
      return { status: "error", fieldErrors: { machineId: [t.engineering.validation.machineRequired] } };
    }
  }

  const inspection = await prisma.safetyInspection.create({
    data: {
      inspectionDate: data.inspectionDate,
      machineId: data.machineId,
      area: data.area,
      inspectionType: data.inspectionType,
      riskLevel: data.riskLevel,
      findings: data.findings,
      correctiveAction: data.correctiveAction,
      createdById: user.id,
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "engineering.safety.create",
    module: "engineering",
    entityType: "SafetyInspection",
    entityId: inspection.id,
    description: `Safety inspection logged for ${inspection.area} (${inspection.riskLevel})`,
    newValue: { area: inspection.area, riskLevel: inspection.riskLevel, type: inspection.inspectionType },
    ipAddress: await auditContext(),
  });

  revalidateEngineering("/engineering/safety");
  redirect(`/engineering/safety/${inspection.id}?saved=created`);
}

export async function closeSafetyInspectionAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "engineering");
  const { t } = await getDictionary();
  if (!hasPermission(user, "engineering.safety.close")) return denied(t);

  const inspectionId = text(formData, "inspectionId");
  const closeNote = optionalText(formData, "closeNote");

  const inspection = await prisma.safetyInspection.findUnique({ where: { id: inspectionId } });
  if (!inspection) return { status: "error", message: t.engineering.validation.notFound };
  if (inspection.status === "CLOSED") return { status: "error", message: t.engineering.validation.alreadyClosed };

  const updated = await prisma.safetyInspection.update({
    where: { id: inspection.id },
    data: {
      status: "CLOSED",
      closedAt: new Date(),
      closedById: user.id,
      correctiveAction: closeNote ? `${inspection.correctiveAction ? `${inspection.correctiveAction}\n` : ""}${closeNote}` : inspection.correctiveAction,
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "engineering.safety.close",
    module: "engineering",
    entityType: "SafetyInspection",
    entityId: inspection.id,
    description: `Closed safety inspection for ${inspection.area}`,
    oldValue: { status: inspection.status },
    newValue: { status: updated.status, closeNote },
    ipAddress: await auditContext(),
  });

  revalidateEngineering("/engineering/safety");
  redirect(`/engineering/safety/${inspection.id}?saved=closed`);
}

export async function createWorkOrderAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "engineering");
  const { t } = await getDictionary();
  if (!hasPermission(user, "engineering.maintenance.create")) return denied(t);

  const schema = z.object({
    machineId: z.string().min(1, t.engineering.validation.machineRequired),
    title: z.string().trim().min(3, t.engineering.validation.nameMin).max(140),
    description: z.string().trim().min(5, t.engineering.validation.commentMin).max(4000),
    priority: z.enum(PRIORITIES),
  });

  const parsed = schema.safeParse({
    machineId: text(formData, "machineId"),
    title: text(formData, "title"),
    description: text(formData, "description"),
    priority: text(formData, "priority") || "MEDIUM",
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  const machine = await prisma.machine.findUnique({ where: { id: data.machineId } });
  if (!machine) {
    return { status: "error", fieldErrors: { machineId: [t.engineering.validation.machineRequired] } };
  }

  const order = await prisma.maintenanceWorkOrder.create({
    data: {
      machineId: data.machineId,
      title: data.title,
      description: data.description,
      priority: data.priority,
      requestedById: user.id,
    },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "engineering.maintenance.create",
    module: "engineering",
    entityType: "MaintenanceWorkOrder",
    entityId: order.id,
    description: `Raised maintenance request for ${machine.code}: ${order.title}`,
    newValue: { machine: machine.code, priority: order.priority },
    ipAddress: await auditContext(),
  });

  revalidateEngineering("/engineering/maintenance");
  redirect(`/engineering/maintenance/${order.id}?saved=created`);
}

export async function approveWorkOrderAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "engineering");
  const { t } = await getDictionary();
  if (!hasPermission(user, "engineering.maintenance.approve")) return denied(t);

  const orderId = text(formData, "orderId");
  const order = await prisma.maintenanceWorkOrder.findUnique({
    where: { id: orderId },
    include: { machine: true },
  });
  if (!order) return { status: "error", message: t.engineering.validation.notFound };
  if (order.status !== "REQUESTED") return { status: "error", message: t.engineering.validation.invalidTransition };
  if (order.requestedById === user.id && !canBypassMakerChecker(user)) {
    return { status: "error", message: t.engineering.validation.sameApprover };
  }

  const updated = await prisma.maintenanceWorkOrder.update({
    where: { id: order.id },
    data: { status: "APPROVED", approvedById: user.id, approvedAt: new Date() },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "engineering.maintenance.approve",
    module: "engineering",
    entityType: "MaintenanceWorkOrder",
    entityId: order.id,
    description: `Approved maintenance work order for ${order.machine.code}: ${order.title}`,
    oldValue: { status: order.status },
    newValue: { status: updated.status },
    ipAddress: await auditContext(),
  });

  revalidateEngineering("/engineering/maintenance");
  redirect(`/engineering/maintenance/${order.id}?saved=approved`);
}

export async function cancelWorkOrderAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "engineering");
  const { t } = await getDictionary();
  if (!hasPermission(user, "engineering.maintenance.approve")) return denied(t);

  const orderId = text(formData, "orderId");
  const order = await prisma.maintenanceWorkOrder.findUnique({ where: { id: orderId } });
  if (!order) return { status: "error", message: t.engineering.validation.notFound };
  if (order.status !== "REQUESTED") return { status: "error", message: t.engineering.validation.invalidTransition };

  await prisma.maintenanceWorkOrder.update({
    where: { id: order.id },
    data: { status: "CANCELLED" },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "engineering.maintenance.cancel",
    module: "engineering",
    entityType: "MaintenanceWorkOrder",
    entityId: order.id,
    description: `Cancelled maintenance work order ${order.title}`,
    oldValue: { status: order.status },
    newValue: { status: "CANCELLED" },
    ipAddress: await auditContext(),
  });

  revalidateEngineering("/engineering/maintenance");
  redirect(`/engineering/maintenance/${order.id}?saved=cancelled`);
}

export async function startWorkOrderAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "engineering");
  const { t } = await getDictionary();
  if (!hasPermission(user, "engineering.maintenance.complete")) return denied(t);

  const orderId = text(formData, "orderId");
  const order = await prisma.maintenanceWorkOrder.findUnique({
    where: { id: orderId },
    include: { machine: true },
  });
  if (!order) return { status: "error", message: t.engineering.validation.notFound };
  if (order.status !== "APPROVED") return { status: "error", message: t.engineering.validation.invalidTransition };

  await prisma.$transaction([
    prisma.maintenanceWorkOrder.update({
      where: { id: order.id },
      data: { status: "IN_PROGRESS", startedAt: new Date() },
    }),
    prisma.machine.update({
      where: { id: order.machineId },
      data: { status: "UNDER_MAINTENANCE" },
    }),
  ]);

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "engineering.maintenance.start",
    module: "engineering",
    entityType: "MaintenanceWorkOrder",
    entityId: order.id,
    description: `Started maintenance work on ${order.machine.code}: ${order.title}`,
    oldValue: { status: order.status, machineStatus: order.machine.status },
    newValue: { status: "IN_PROGRESS", machineStatus: "UNDER_MAINTENANCE" },
    ipAddress: await auditContext(),
  });

  revalidateEngineering("/engineering/maintenance");
  redirect(`/engineering/maintenance/${order.id}?saved=started`);
}

export async function completeWorkOrderAction(
  _prev: EngActionState,
  formData: FormData,
): Promise<EngActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "engineering");
  const { t } = await getDictionary();
  if (!hasPermission(user, "engineering.maintenance.complete")) return denied(t);

  const orderId = text(formData, "orderId");
  const schema = z.object({
    resolution: z.string().trim().min(3, t.engineering.validation.resolution).max(4000),
    costTzs: z.number().nonnegative(t.engineering.validation.numberInvalid).max(100_000_000).optional(),
    payee: z.string().trim().min(2, t.engineering.validation.required).max(160).optional(),
  });
  const parsed = schema.safeParse({
    resolution: text(formData, "resolution"),
    costTzs: optionalNumberValue(formData, "costTzs"),
    payee: optionalText(formData, "payee"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  if ((parsed.data.costTzs ?? 0) > 0 && !parsed.data.payee) {
    return { status: "error", fieldErrors: { payee: [t.engineering.validation.required] } };
  }

  const order = await prisma.maintenanceWorkOrder.findUnique({
    where: { id: orderId },
    include: { machine: true },
  });
  if (!order) return { status: "error", message: t.engineering.validation.notFound };
  if (order.status !== "IN_PROGRESS") return { status: "error", message: t.engineering.validation.invalidTransition };

  let outcome: { expenseId: string | null } | "unavailable";
  try {
    outcome = await withSerializable(async (tx) => {
      const current = await tx.maintenanceWorkOrder.findUnique({
        where: { id: orderId },
        include: { machine: true },
      });
      if (!current || current.status !== "IN_PROGRESS") return "unavailable";
      const updated = await tx.maintenanceWorkOrder.updateMany({
        where: { id: current.id, status: "IN_PROGRESS" },
        data: {
          status: "COMPLETED",
          completedAt: new Date(),
          resolution: parsed.data.resolution,
          costTzs: parsed.data.costTzs !== undefined ? String(roundMoney(parsed.data.costTzs)) : undefined,
        },
      });
      if (updated.count === 0) return "unavailable";
      if (current.machine.status === "UNDER_MAINTENANCE") {
        await tx.machine.update({
          where: { id: current.machineId },
          data: { status: "OPERATIONAL" },
        });
      }

      const cost = roundMoney(parsed.data.costTzs ?? 0);
      if (cost <= 0) return { expenseId: null };
      const department = await tx.department.findUnique({
        where: { code: "ENG" },
        select: { id: true },
      });
      const reference = workOrderNumber(current.seq);
      const expense = await tx.expense.create({
        data: {
          expenseDate: todayUtc(),
          category: "MAINTENANCE",
          departmentId: department?.id,
          payee: parsed.data.payee!,
          description: `${reference}: ${current.title}`,
          amount: String(cost),
          supportingRef: reference,
          createdById: user.id,
        },
      });
      await ensureFinanceClearance(tx, {
        sourceType: "expense",
        sourceId: expense.id,
        departmentCode: "ENG",
        description: `Maintenance ${reference}: ${current.title}`,
        amount: cost,
        requestedById: user.id,
      });
      return { expenseId: expense.id };
    });
  } catch {
    return { status: "error", message: t.engineering.validation.generic };
  }
  if (outcome === "unavailable") {
    return { status: "error", message: t.engineering.validation.invalidTransition };
  }

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "engineering.maintenance.complete",
    module: "engineering",
    entityType: "MaintenanceWorkOrder",
    entityId: order.id,
    description: `Completed maintenance work on ${order.machine.code}: ${order.title}`,
    oldValue: { status: order.status },
    newValue: {
      status: "COMPLETED",
      resolution: parsed.data.resolution,
      costTzs: parsed.data.costTzs,
      expenseId: outcome.expenseId,
    },
    ipAddress: await auditContext(),
  });

  revalidateEngineering("/engineering/maintenance");
  revalidatePath("/finance/expenses");
  revalidatePath("/finance/clearance");
  redirect(`/engineering/maintenance/${order.id}?saved=completed`);
}
