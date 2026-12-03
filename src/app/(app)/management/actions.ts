"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma, type Employee } from "@prisma/client";
import type { Dictionary } from "@/i18n";
import { getDictionary } from "@/lib/locale";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { hasPermission } from "@/lib/rbac";
import {
  assertDepartmentAccess,
  authorizedEmployeeDepartmentCodes,
  canBypassMakerChecker,
  canRecordForEmployee,
  canUseEmployeeWorkflows,
  hasDepartmentAccess,
} from "@/lib/hr/access";
import { isEmployeeDepartmentCode } from "@/lib/hr/departments";
import type { HrActionState } from "@/lib/hr/form-state";
import { fileFromFormData, storeHrFile } from "@/lib/hr/documents";
import { employeeIdentityQuery } from "@/lib/hr/employee-identity-query";
import { lockEmployeeIdentityKeys } from "@/lib/hr/identity-lock";
import { decisionReturnPath } from "@/lib/system/approvals";
import {
  inclusiveDays,
  parseDateInput,
  todayUtc,
} from "@/lib/hr/format";

const EMPLOYEE_CATEGORIES = ["PERMANENT", "FIXED_TERM", "PROBATION"] as const;
const LEAVE_TYPES = ["ANNUAL", "SICK", "MATERNITY", "PATERNITY", "COMPASSIONATE", "UNPAID"] as const;
const PHONE_PATTERN = /^\+?[0-9][0-9\s()-]{6,19}$/;

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function optionalText(formData: FormData, key: string): string | undefined {
  const value = text(formData, key);
  return value.length > 0 ? value : undefined;
}

function fieldError(message: string): HrActionState {
  return { status: "error", message };
}

function toFieldErrors(error: z.ZodError): HrActionState {
  return { status: "error", fieldErrors: error.flatten().fieldErrors };
}

async function auditContext() {
  const headerStore = await headers();
  return clientInfoFromHeaders(headerStore).ipAddress;
}

function touchManagement(path?: string) {
  revalidatePath("/management");
  revalidatePath("/system/approvals");
  revalidatePath("/management/past-workers");
  revalidatePath("/dashboard");
  revalidatePath("/workflows");
  if (path) revalidatePath(path);
}

const dateValue = z.custom<Date>((value) => value instanceof Date, {
  message: "Enter a valid date.",
});
const optionalDate = z.date().nullable().optional();

function employeeSchema(t: Dictionary) {
  return z.object({
    fullName: z.string().trim().min(3, t.management.validation.nameMin).max(120),
    phone: z.string().trim().regex(PHONE_PATTERN, t.management.validation.phoneInvalid),
    email: z.string().trim().email(t.management.validation.emailInvalid).optional(),
    dateOfBirth: optionalDate,
    nidaNumber: z.string().trim().max(40).optional(),
    fromField: z.string().trim().max(160).optional(),
    relativeName: z.string().trim().max(120).optional(),
    relativePhone: z
      .string()
      .trim()
      .regex(PHONE_PATTERN, t.management.validation.phoneInvalid)
      .optional(),
    sponsor1Name: z.string().trim().max(120).optional(),
    sponsor1Phone: z
      .string()
      .trim()
      .regex(PHONE_PATTERN, t.management.validation.phoneInvalid)
      .optional(),
    sponsor2Name: z.string().trim().max(120).optional(),
    sponsor2Phone: z
      .string()
      .trim()
      .regex(PHONE_PATTERN, t.management.validation.phoneInvalid)
      .optional(),
    departmentId: z.string().min(1, t.management.validation.departmentRequired),
    positionId: z.string().optional(),
    supervisorId: z.string().optional(),
    category: z.enum(EMPLOYEE_CATEGORIES),
    salaryGrade: z.string().trim().max(40).optional(),
    basicSalaryTzs: z.number().nonnegative(t.finance.validation.numberInvalid).max(1_000_000_000_000).optional(),
    bankName: z.string().trim().max(80).optional(),
    bankAccount: z.string().trim().max(40).optional(),
    hiredAt: dateValue,
    notes: z.string().trim().max(2000).optional(),
  });
}

function parseEmployeeForm(formData: FormData, t: Dictionary) {
  return employeeSchema(t).safeParse({
    fullName: text(formData, "fullName"),
    phone: text(formData, "phone"),
    email: optionalText(formData, "email"),
    dateOfBirth: parseDateInput(formData.get("dateOfBirth")),
    nidaNumber: optionalText(formData, "nidaNumber"),
    fromField: optionalText(formData, "fromField"),
    relativeName: optionalText(formData, "relativeName"),
    relativePhone: optionalText(formData, "relativePhone"),
    sponsor1Name: optionalText(formData, "sponsor1Name"),
    sponsor1Phone: optionalText(formData, "sponsor1Phone"),
    sponsor2Name: optionalText(formData, "sponsor2Name"),
    sponsor2Phone: optionalText(formData, "sponsor2Phone"),
    departmentId: text(formData, "departmentId"),
    positionId: optionalText(formData, "positionId"),
    supervisorId: optionalText(formData, "supervisorId"),
    category: text(formData, "category") || "PERMANENT",
    salaryGrade: optionalText(formData, "salaryGrade"),
    basicSalaryTzs: (() => {
      const raw = text(formData, "basicSalaryTzs");
      return raw.length > 0 ? Number(raw) : undefined;
    })(),
    bankName: optionalText(formData, "bankName"),
    bankAccount: optionalText(formData, "bankAccount"),
    hiredAt: parseDateInput(formData.get("hiredAt")),
    notes: optionalText(formData, "notes"),
  });
}

async function validateEmployeeReferences(
  data: {
    departmentId: string;
    positionId?: string;
    supervisorId?: string;
  },
  t: Dictionary,
  selfId?: string,
): Promise<HrActionState | null> {
  const department = await prisma.department.findUnique({
    where: { id: data.departmentId },
    select: { code: true },
  });
  if (!department || !isEmployeeDepartmentCode(department.code)) {
    return { status: "error", fieldErrors: { departmentId: [t.management.validation.departmentRequired] } };
  }
  if (data.positionId) {
    const position = await prisma.position.findUnique({ where: { id: data.positionId } });
    if (!position) {
      return { status: "error", fieldErrors: { positionId: [t.management.validation.required] } };
    }
  }
  if (data.supervisorId) {
    if (data.supervisorId === selfId) {
      return { status: "error", fieldErrors: { supervisorId: [t.management.validation.required] } };
    }
    const supervisor = await prisma.employee.findUnique({ where: { id: data.supervisorId } });
    if (!supervisor || supervisor.status !== "ACTIVE") {
      return { status: "error", fieldErrors: { supervisorId: [t.management.validation.required] } };
    }
  }
  return null;
}

type EmployeeIdentity = {
  fullName: string;
  phone: string;
  email: string | null;
  nidaNumber: string | null;
  dateOfBirth: string | null;
};

type EmployeeIdentityInput = {
  fullName: string;
  phone: string;
  email?: string | null;
  nidaNumber?: string | null;
  dateOfBirth?: Date | null;
};

class DuplicateEmployeeError extends Error {
  constructor(readonly state: HrActionState) {
    super("Duplicate employee");
  }
}

function normalizedName(value: string): string {
  return value.trim().toLocaleLowerCase("en").replace(/\s+/g, " ");
}

function normalizedPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.length === 10 && digits.startsWith("0") ? `255${digits.slice(1)}` : digits;
}

function normalizedNida(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function employeeIdentity(data: EmployeeIdentityInput, canSeeSensitive: boolean): EmployeeIdentity {
  return {
    fullName: normalizedName(data.fullName),
    phone: normalizedPhone(data.phone),
    email: data.email?.trim().toLowerCase() || null,
    nidaNumber: canSeeSensitive ? normalizedNida(data.nidaNumber ?? "") || null : null,
    dateOfBirth: data.dateOfBirth ? data.dateOfBirth.toISOString().slice(0, 10) : null,
  };
}

function identityLockKeys(identity: EmployeeIdentity): string[] {
  const keys = [`employee:name-phone:${identity.fullName}:${identity.phone}`];
  if (identity.dateOfBirth) keys.push(`employee:name-dob:${identity.fullName}:${identity.dateOfBirth}`);
  if (identity.email) keys.push(`employee:email:${identity.email}`);
  if (identity.nidaNumber) keys.push(`employee:nida:${identity.nidaNumber}`);
  return keys;
}

async function assertUniqueEmployee(
  tx: Prisma.TransactionClient,
  identity: EmployeeIdentity,
  t: Dictionary,
  exceptId?: string,
) {
  const matches = await tx.$queryRaw<Array<{ id: string; fullName: string; phone: string; email: string | null; nidaNumber: string | null; dateOfBirth: string | null }>>(
    employeeIdentityQuery(identity, exceptId),
  );
  if (matches.length === 0) return;

  const errors: Record<string, string[]> = {};
  const duplicate = matches.find((match) => (
    (normalizedName(match.fullName) === identity.fullName && normalizedPhone(match.phone) === identity.phone)
    || (identity.dateOfBirth !== null && normalizedName(match.fullName) === identity.fullName && match.dateOfBirth === identity.dateOfBirth)
    || (identity.email !== null && match.email?.trim().toLowerCase() === identity.email)
    || (identity.nidaNumber !== null && normalizedNida(match.nidaNumber ?? "") === identity.nidaNumber)
  ));
  if (!duplicate) return;
  if (normalizedName(duplicate.fullName) === identity.fullName && (
    normalizedPhone(duplicate.phone) === identity.phone
    || (identity.dateOfBirth !== null && duplicate.dateOfBirth === identity.dateOfBirth)
  )) errors.fullName = [t.management.validation.employeeAlreadyExists];
  if (identity.email && duplicate.email?.trim().toLowerCase() === identity.email) errors.email = [t.management.validation.employeeAlreadyExists];
  if (identity.nidaNumber && normalizedNida(duplicate.nidaNumber ?? "") === identity.nidaNumber) errors.nidaNumber = [t.management.validation.employeeAlreadyExists];
  throw new DuplicateEmployeeError({
    status: "error",
    message: t.common.duplicateEntity,
    fieldErrors: errors,
  });
}

export async function createEmployeeAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.employees.create")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const parsed = parseEmployeeForm(formData, t);
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  const referenceError = await validateEmployeeReferences(data, t);
  if (referenceError) return referenceError;

  const canSeeSensitive = hasPermission(user, "management.sensitive.view");
  const identity = employeeIdentity(data, canSeeSensitive);
  let employee: Employee;
  try {
    employee = await prisma.$transaction(async (tx) => {
      await lockEmployeeIdentityKeys(tx, identityLockKeys(identity));
      await assertUniqueEmployee(tx, identity, t);
      const created = await tx.employee.create({
        data: {
          fullName: data.fullName,
          phone: data.phone,
          email: data.email ?? null,
          dateOfBirth: data.dateOfBirth ?? null,
          nidaNumber: canSeeSensitive ? data.nidaNumber ?? null : null,
          fromField: data.fromField ?? null,
          relativeName: data.relativeName ?? null,
          relativePhone: data.relativePhone ?? null,
          sponsor1Name: data.sponsor1Name ?? null,
          sponsor1Phone: data.sponsor1Phone ?? null,
          sponsor2Name: data.sponsor2Name ?? null,
          sponsor2Phone: data.sponsor2Phone ?? null,
          departmentId: data.departmentId,
          positionId: data.positionId ?? null,
          supervisorId: data.supervisorId ?? null,
          category: data.category,
          salaryGrade: canSeeSensitive ? data.salaryGrade ?? null : null,
          basicSalaryTzs:
            canSeeSensitive && data.basicSalaryTzs !== undefined
              ? String(data.basicSalaryTzs)
              : null,
          bankName: canSeeSensitive ? data.bankName ?? null : null,
          bankAccount: canSeeSensitive ? data.bankAccount ?? null : null,
          hiredAt: data.hiredAt,
          notes: data.notes ?? null,
          createdById: user.id,
        },
      });
      await tx.employmentEvent.create({
        data: {
          employeeId: created.id,
          type: "JOINED",
          summary: "Employee registered",
          effectiveDate: data.hiredAt,
        },
      });
      return created;
    });
  } catch (error) {
    if (error instanceof DuplicateEmployeeError) return error.state;
    throw error;
  }

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.employee.created",
    module: "management",
    entityType: "Employee",
    entityId: employee.id,
    description: `Registered employee ${employee.fullName}`,
    newValue: {
      departmentId: employee.departmentId,
      category: employee.category,
      hiredAt: data.hiredAt.toISOString(),
    },
    ipAddress,
  });

  touchManagement(`/management/employees/${employee.id}`);
  redirect(`/management/employees/${employee.id}?saved=created`);
}

export async function updateEmployeeAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.employees.edit")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const employeeId = text(formData, "employeeId");
  const existing = await prisma.employee.findUnique({ where: { id: employeeId } });
  if (!existing) return fieldError(t.management.errors.notFound);
  if (existing.status === "ARCHIVED") return fieldError(t.management.employees.archivedNotice);

  const parsed = parseEmployeeForm(formData, t);
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  const referenceError = await validateEmployeeReferences(data, t, existing.id);
  if (referenceError) return referenceError;

  const canSeeSensitive = hasPermission(user, "management.sensitive.view");
  const identity = employeeIdentity(data, canSeeSensitive);
  const previousIdentity = employeeIdentity(existing, true);
  let updated: Employee | null;
  try {
    updated = await prisma.$transaction(async (tx) => {
      await lockEmployeeIdentityKeys(tx, [previousIdentity, identity].flatMap(identityLockKeys));
      await assertUniqueEmployee(tx, identity, t, existing.id);
      const result = await tx.employee.updateMany({
        where: { id: existing.id, status: "ACTIVE" },
        data: {
          fullName: data.fullName,
          phone: data.phone,
          email: data.email ?? null,
          dateOfBirth: data.dateOfBirth ?? null,
          fromField: data.fromField ?? null,
          relativeName: data.relativeName ?? null,
          relativePhone: data.relativePhone ?? null,
          sponsor1Name: data.sponsor1Name ?? null,
          sponsor1Phone: data.sponsor1Phone ?? null,
          sponsor2Name: data.sponsor2Name ?? null,
          sponsor2Phone: data.sponsor2Phone ?? null,
          departmentId: data.departmentId,
          positionId: data.positionId ?? null,
          supervisorId: data.supervisorId ?? null,
          category: data.category,
          hiredAt: data.hiredAt,
          notes: data.notes ?? null,
          ...(canSeeSensitive
            ? {
                nidaNumber: data.nidaNumber ?? null,
                salaryGrade: data.salaryGrade ?? null,
                basicSalaryTzs:
                  data.basicSalaryTzs !== undefined ? String(data.basicSalaryTzs) : null,
                bankName: data.bankName ?? null,
                bankAccount: data.bankAccount ?? null,
              }
            : {}),
        },
      });
      if (result.count === 0) return null;
      const employee = await tx.employee.findUniqueOrThrow({ where: { id: existing.id } });
      await tx.user.updateMany({
        where: { employeeId: employee.id },
        data: { departmentId: employee.departmentId, positionId: employee.positionId },
      });
      if (existing.departmentId !== data.departmentId) {
        await tx.employmentEvent.create({
          data: {
            employeeId: employee.id,
            type: "TRANSFERRED",
            summary: "Department changed",
            effectiveDate: todayUtc(),
          },
        });
      }
      return employee;
    });
  } catch (error) {
    if (error instanceof DuplicateEmployeeError) return error.state;
    throw error;
  }
  if (!updated) return fieldError(t.management.employees.archivedNotice);

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.employee.updated",
    module: "management",
    entityType: "Employee",
    entityId: updated.id,
    description: `Updated employee record for ${updated.fullName}`,
    oldValue: {
      departmentId: existing.departmentId,
      category: existing.category,
      status: existing.status,
    },
    newValue: {
      departmentId: updated.departmentId,
      category: updated.category,
      status: updated.status,
    },
    ipAddress,
  });

  touchManagement(`/management/employees/${updated.id}`);
  redirect(`/management/employees/${updated.id}?saved=updated`);
}

export async function archiveEmployeeAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.employees.archive")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const employeeId = text(formData, "employeeId");
  const reason = text(formData, "archiveReason");
  if (reason.length < 3) {
    return { status: "error", fieldErrors: { archiveReason: [t.management.validation.required] } };
  }

  const employee = await prisma.employee.findUnique({ where: { id: employeeId } });
  if (!employee) return fieldError(t.management.errors.notFound);
  if (employee.status === "ARCHIVED") return fieldError(t.management.employees.archivedNotice);

  const archived = await prisma.$transaction(async (tx) => {
    const result = await tx.employee.updateMany({
      where: { id: employee.id, status: "ACTIVE" },
      data: {
        status: "ARCHIVED",
        archivedAt: new Date(),
        archiveReason: reason,
      },
    });
    if (result.count === 0) return false;
    await tx.employmentContract.updateMany({
      where: { employeeId: employee.id, status: "ACTIVE" },
      data: { status: "TERMINATED" },
    });
    await tx.employmentEvent.create({
      data: {
        employeeId: employee.id,
        type: "ARCHIVED",
        summary: reason,
        effectiveDate: todayUtc(),
      },
    });
    return true;
  });
  if (!archived) return fieldError(t.management.employees.archivedNotice);

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.employee.archived",
    module: "management",
    entityType: "Employee",
    entityId: employee.id,
    description: `Archived employee ${employee.fullName}`,
    oldValue: { status: employee.status },
    newValue: { status: "ARCHIVED", reason },
    ipAddress,
  });

  touchManagement();
  redirect(`/management/past-workers?saved=archived`);
}

export async function createCasualWorkerAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.casual_workers.create")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const schema = z.object({
    fullName: z.string().trim().min(3, t.management.validation.nameMin).max(120),
    phone: z.string().trim().regex(PHONE_PATTERN, t.management.validation.phoneInvalid),
    fromField: z.string().trim().max(160).optional(),
    relativeContacts: z.string().trim().max(200).optional(),
    departmentId: z.string().min(1, t.management.validation.departmentRequired),
    dailyRate: z.number().positive(t.management.validation.rateInvalid).max(10_000_000),
    startDate: dateValue,
    notes: z.string().trim().max(2000).optional(),
  });

  const parsed = schema.safeParse({
    fullName: text(formData, "fullName"),
    phone: text(formData, "phone"),
    fromField: optionalText(formData, "fromField"),
    relativeContacts: optionalText(formData, "relativeContacts"),
    departmentId: text(formData, "departmentId"),
    dailyRate: Number(text(formData, "dailyRate")),
    startDate: parseDateInput(formData.get("startDate")),
    notes: optionalText(formData, "notes"),
  });

  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  const department = await prisma.department.findUnique({ where: { id: data.departmentId } });
  if (!department) {
    return { status: "error", fieldErrors: { departmentId: [t.management.validation.departmentRequired] } };
  }

  const duplicateWorker = await prisma.casualWorker.findFirst({
    where: { fullName: { equals: data.fullName, mode: "insensitive" } },
    select: { id: true },
  });
  if (duplicateWorker) {
    return {
      status: "error",
      message: t.common.duplicateEntity,
      fieldErrors: { fullName: [t.common.duplicateEntity] },
    };
  }

  const worker = await prisma.casualWorker.create({
    data: {
      fullName: data.fullName,
      phone: data.phone,
      fromField: data.fromField ?? null,
      relativeContacts: data.relativeContacts ?? null,
      departmentId: data.departmentId,
      dailyRate: data.dailyRate,
      startDate: data.startDate,
      notes: data.notes ?? null,
    },
  });

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.casual.created",
    module: "management",
    entityType: "CasualWorker",
    entityId: worker.id,
    description: `Registered casual worker ${worker.fullName}`,
    newValue: { departmentId: worker.departmentId, dailyRate: data.dailyRate },
    ipAddress,
  });

  touchManagement(`/management/casual-workers/${worker.id}`);
  redirect(`/management/casual-workers/${worker.id}?saved=created`);
}

export async function addCasualAssignmentAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.casual_workers.create")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const workerId = text(formData, "workerId");
  const worker = await prisma.casualWorker.findUnique({ where: { id: workerId } });
  if (!worker) return fieldError(t.management.errors.notFound);
  if (worker.status !== "ACTIVE") return fieldError(t.management.casual.inactiveNote);

  const schema = z.object({
    workDate: dateValue,
    description: z.string().trim().min(3, t.management.validation.required).max(500),
    days: z.number().positive(t.management.validation.daysInvalid).max(31),
  });
  const parsed = schema.safeParse({
    workDate: parseDateInput(formData.get("workDate")),
    description: text(formData, "description"),
    days: Number(text(formData, "days") || "1"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);

  const assignment = await prisma.casualAssignment.create({
    data: {
      workerId: worker.id,
      workDate: parsed.data.workDate,
      description: parsed.data.description,
      days: parsed.data.days,
      departmentId: worker.departmentId,
    },
  });

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.casual.assignment",
    module: "management",
    entityType: "CasualAssignment",
    entityId: assignment.id,
    description: `Recorded assignment for ${worker.fullName}`,
    newValue: { workDate: parsed.data.workDate.toISOString(), days: parsed.data.days },
    ipAddress,
  });

  touchManagement(`/management/casual-workers/${worker.id}`);
  redirect(`/management/casual-workers/${worker.id}?saved=assignment`);
}

export async function markCasualInactiveAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.casual_workers.create")) {
    return fieldError(t.management.errors.notAllowed);
  }
  const workerId = text(formData, "workerId");
  const worker = await prisma.casualWorker.findUnique({ where: { id: workerId } });
  if (!worker) return fieldError(t.management.errors.notFound);
  if (worker.status !== "ACTIVE") return fieldError(t.management.casual.inactiveNote);

  await prisma.casualWorker.update({
    where: { id: worker.id },
    data: { status: "INACTIVE", endDate: worker.endDate ?? todayUtc() },
  });

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.casual.inactive",
    module: "management",
    entityType: "CasualWorker",
    entityId: worker.id,
    description: `Marked casual worker ${worker.fullName} inactive`,
    oldValue: { status: worker.status },
    newValue: { status: "INACTIVE" },
    ipAddress,
  });

  touchManagement(`/management/casual-workers/${worker.id}`);
  redirect(`/management/casual-workers/${worker.id}?saved=inactive`);
}

const contractSchema = z.object({
  employeeId: z.string().min(1),
  startDate: dateValue,
  endDate: z.date().nullable(),
  notes: z.string().trim().max(2000).optional(),
});

export async function createContractAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.contracts.create")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const parsed = contractSchema.safeParse({
    employeeId: text(formData, "employeeId"),
    startDate: parseDateInput(formData.get("startDate")),
    endDate: parseDateInput(formData.get("endDate")),
    notes: optionalText(formData, "notes"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);

  const data = parsed.data;
  if (data.endDate && data.endDate < data.startDate) {
    return { status: "error", fieldErrors: { endDate: [t.management.validation.dateOrder] } };
  }

  const employee = await prisma.employee.findUnique({ where: { id: data.employeeId } });
  if (!employee || employee.status !== "ACTIVE") {
    return fieldError(t.management.validation.notActiveEmployee);
  }

  const file = fileFromFormData(formData, "document");
  const stored = await storeHrFile(file, t);
  if (!stored.ok) return fieldError(stored.error);

  const latest = await prisma.employmentContract.findFirst({
    where: { employeeId: employee.id },
    orderBy: { version: "desc" },
    select: { version: true },
  });

  const contract = await prisma.$transaction(async (tx) => {
    await tx.employmentContract.updateMany({
      where: { employeeId: employee.id, status: "ACTIVE" },
      data: { status: "RENEWED" },
    });
    const created = await tx.employmentContract.create({
      data: {
        employeeId: employee.id,
        version: (latest?.version ?? 0) + 1,
        startDate: data.startDate,
        endDate: data.endDate,
        notes: data.notes ?? null,
      },
    });
    if (stored.upload) {
      await tx.hrDocument.create({
        data: {
          title: "Employment contract",
          ...stored.upload,
          contractId: created.id,
          employeeId: employee.id,
          uploadedById: user.id,
        },
      });
    }
    await tx.employmentEvent.create({
      data: {
        employeeId: employee.id,
        type: created.version > 1 ? "CONTRACT_RENEWED" : "CONTRACT_STARTED",
        summary: `Contract version ${created.version}`,
        effectiveDate: data.startDate,
      },
    });
    return created;
  });

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.contract.created",
    module: "management",
    entityType: "EmploymentContract",
    entityId: contract.id,
    description: `Created contract v${contract.version} for ${employee.fullName}`,
    newValue: {
      employeeId: employee.id,
      startDate: data.startDate.toISOString(),
      endDate: data.endDate?.toISOString() ?? null,
    },
    ipAddress,
  });

  touchManagement(`/management/contracts/${contract.id}`);
  redirect(`/management/contracts/${contract.id}?saved=created`);
}

export async function renewContractAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.contracts.renew")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const contractId = text(formData, "contractId");
  const contract = await prisma.employmentContract.findUnique({
    where: { id: contractId },
    include: { employee: true },
  });
  if (!contract) return fieldError(t.management.errors.notFound);
  if (contract.status !== "ACTIVE") return fieldError(t.management.errors.generic);

  const startDate = parseDateInput(formData.get("startDate"));
  const endDate = parseDateInput(formData.get("endDate"));
  if (!startDate) {
    return { status: "error", fieldErrors: { startDate: [t.management.validation.dateInvalid] } };
  }
  if (endDate && endDate < startDate) {
    return { status: "error", fieldErrors: { endDate: [t.management.validation.dateOrder] } };
  }

  const file = fileFromFormData(formData, "document");
  const stored = await storeHrFile(file, t);
  if (!stored.ok) return fieldError(stored.error);

  const renewed = await prisma.$transaction(async (tx) => {
    await tx.employmentContract.update({
      where: { id: contract.id },
      data: { status: "RENEWED" },
    });
    const created = await tx.employmentContract.create({
      data: {
        employeeId: contract.employeeId,
        version: contract.version + 1,
        startDate,
        endDate,
        notes: optionalText(formData, "notes") ?? null,
      },
    });
    if (stored.upload) {
      await tx.hrDocument.create({
        data: {
          title: "Renewed employment contract",
          ...stored.upload,
          contractId: created.id,
          employeeId: contract.employeeId,
          uploadedById: user.id,
        },
      });
    }
    await tx.employmentEvent.create({
      data: {
        employeeId: contract.employeeId,
        type: "CONTRACT_RENEWED",
        summary: `Contract version ${created.version}`,
        effectiveDate: startDate,
      },
    });
    return created;
  });

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.contract.renewed",
    module: "management",
    entityType: "EmploymentContract",
    entityId: renewed.id,
    description: `Renewed contract for ${contract.employee.fullName}`,
    oldValue: { contractId: contract.id, version: contract.version },
    newValue: { contractId: renewed.id, version: renewed.version },
    ipAddress,
  });

  touchManagement(`/management/contracts/${renewed.id}`);
  redirect(`/management/contracts/${renewed.id}?saved=renewed`);
}

export async function uploadEmployeeDocumentAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.employees.documents")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const employeeId = text(formData, "employeeId");
  const employee = await prisma.employee.findUnique({ where: { id: employeeId } });
  if (!employee) return fieldError(t.management.errors.notFound);

  const file = fileFromFormData(formData, "document");
  if (!file) return fieldError(t.management.documents.fileHint);

  const stored = await storeHrFile(file, t);
  if (!stored.ok || !stored.upload) return fieldError(stored.ok ? t.management.errors.generic : stored.error);

  const document = await prisma.hrDocument.create({
    data: {
      title: optionalText(formData, "title") ?? file.name,
      ...stored.upload,
      employeeId: employee.id,
      uploadedById: user.id,
    },
  });

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.document.uploaded",
    module: "management",
    entityType: "HrDocument",
    entityId: document.id,
    description: `Uploaded document for ${employee.fullName}`,
    newValue: { fileName: document.fileName, size: document.size },
    ipAddress,
  });

  touchManagement(`/management/employees/${employee.id}`);
  redirect(`/management/employees/${employee.id}?saved=document`);
}

export async function uploadContractDocumentAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.contracts.create")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const contractId = text(formData, "contractId");
  const contract = await prisma.employmentContract.findUnique({
    where: { id: contractId },
    include: { employee: true },
  });
  if (!contract) return fieldError(t.management.errors.notFound);

  const file = fileFromFormData(formData, "document");
  if (!file) return fieldError(t.management.documents.fileHint);

  const stored = await storeHrFile(file, t);
  if (!stored.ok || !stored.upload) return fieldError(stored.ok ? t.management.errors.generic : stored.error);

  const document = await prisma.hrDocument.create({
    data: {
      title: "Employment contract",
      ...stored.upload,
      contractId: contract.id,
      employeeId: contract.employeeId,
      uploadedById: user.id,
    },
  });

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "hr.document.uploaded",
    module: "management",
    entityType: "HrDocument",
    entityId: document.id,
    description: `Uploaded contract document for ${contract.employee.fullName}`,
    newValue: { fileName: document.fileName },
    ipAddress,
  });

  touchManagement(`/management/contracts/${contract.id}`);
  redirect(`/management/contracts/${contract.id}?saved=document`);
}

const performanceSchema = z.object({
  employeeId: z.string().optional(),
  departmentId: z.string().min(1),
  reportDate: dateValue,
  workCompleted: z.string().trim().min(5),
  activities: z.string().trim().max(4000).optional(),
  achievements: z.string().trim().max(4000).optional(),
  challenges: z.string().trim().max(4000).optional(),
});

export async function savePerformanceReportAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  const { t } = await getDictionary();
  const reportId = optionalText(formData, "reportId");
  const intent = text(formData, "intent") === "submit" ? "submit" : "draft";

  const parsed = performanceSchema.safeParse({
    employeeId: optionalText(formData, "employeeId"),
    departmentId: text(formData, "departmentId"),
    reportDate: parseDateInput(formData.get("reportDate")),
    workCompleted: text(formData, "workCompleted"),
    activities: optionalText(formData, "activities"),
    achievements: optionalText(formData, "achievements"),
    challenges: optionalText(formData, "challenges"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  if (data.reportDate.getTime() > todayUtc().getTime()) {
    return { status: "error", fieldErrors: { reportDate: [t.management.validation.dateInvalid] } };
  }

  const existing = reportId
    ? await prisma.dailyPerformanceReport.findUnique({
        where: { id: reportId },
        include: { employee: { include: { department: true } } },
      })
    : null;
  if (reportId && !existing) return fieldError(t.management.errors.notFound);

  let employee = existing?.employee ?? null;
  let selfService = false;

  if (existing) {
    if (existing.status !== "DRAFT" && existing.status !== "RETURNED") {
      return fieldError(t.management.errors.notAllowed);
    }
    if (existing.status === "RETURNED" && intent !== "submit") {
      return fieldError(t.management.performance.resubmitRequired);
    }
    if (employee && employee.id === user.employee?.id && existing.submittedById === user.id) {
      selfService = true;
      if (!hasPermission(user, "workflows.performance.submit") || !canUseEmployeeWorkflows(user)) {
        return fieldError(t.management.errors.notAllowed);
      }
    } else {
      assertDepartmentAccess(user, "management");
      if (!hasPermission(user, "management.performance.submit") || existing.submittedById !== user.id || !employee) {
        return fieldError(t.management.errors.notAllowed);
      }
      if (employee && !canRecordForEmployee(user, employee.department.code)) {
        return fieldError(t.management.errors.notAllowed);
      }
    }
  } else {
    const requestedEmployeeId = data.employeeId;
    if (!requestedEmployeeId) {
      return { status: "error", fieldErrors: { employeeId: [t.management.validation.required] } };
    }
    if (requestedEmployeeId === user.employee?.id) {
      selfService = true;
      if (!hasPermission(user, "workflows.performance.submit") || !canUseEmployeeWorkflows(user)) {
        return fieldError(t.management.errors.notAllowed);
      }
      employee = await prisma.employee.findUnique({
        where: { id: user.employee!.id },
        include: { department: true },
      });
    } else {
      assertDepartmentAccess(user, "management");
      if (!hasPermission(user, "management.performance.submit")) {
        return fieldError(t.management.errors.notAllowed);
      }
      employee = await prisma.employee.findUnique({
        where: { id: requestedEmployeeId },
        include: { department: true },
      });
      if (
        !employee ||
        employee.status !== "ACTIVE" ||
        !canRecordForEmployee(user, employee.department.code)
      ) {
        return failureState(t.management.errors.notAllowed, "employeeId");
      }
    }
  }

  if (!employee || employee.status !== "ACTIVE") {
    return fieldError(t.management.validation.notActiveEmployee);
  }

  const department = employee.department;
  const file = fileFromFormData(formData, "document");
  const stored = await storeHrFile(file, t);
  if (!stored.ok) return fieldError(stored.error);

  const report = await prisma.$transaction(async (tx) => {
    const saved = existing
      ? await tx.dailyPerformanceReport.update({
          where: { id: existing.id },
          data: {
            employeeId: employee.id,
            reportDate: data.reportDate,
            workCompleted: data.workCompleted,
            activities: data.activities ?? null,
            achievements: data.achievements ?? null,
            challenges: data.challenges ?? null,
            ...(intent === "submit"
              ? {
                  status: "SUBMITTED" as const,
                  submittedAt: new Date(),
                  ...(existing?.status === "RETURNED"
                    ? { reviewedById: null, reviewedAt: null, managementComment: null }
                    : {}),
                }
              : {}),
          },
        })
      : await tx.dailyPerformanceReport.create({
          data: {
            employeeId: employee.id,
            departmentId: department.id,
            reportDate: data.reportDate,
            workCompleted: data.workCompleted,
            activities: data.activities ?? null,
            achievements: data.achievements ?? null,
            challenges: data.challenges ?? null,
            status: intent === "submit" ? "SUBMITTED" : "DRAFT",
            submittedById: user.id,
            submittedAt: intent === "submit" ? new Date() : null,
          },
        });

    if (intent === "submit") {
      await tx.performanceReviewEvent.create({
        data: {
          reportId: saved.id,
          actorId: user.id,
          action: existing?.status === "RETURNED" ? "RESUBMITTED" : "SUBMITTED",
          fromStatus: existing?.status ?? "DRAFT",
          toStatus: "SUBMITTED",
        },
      });
    }
    if (stored.upload) {
      await tx.hrDocument.create({
        data: {
          title: "Daily performance attachment",
          ...stored.upload,
          performanceReportId: saved.id,
          uploadedById: user.id,
        },
      });
    }
    return saved;
  });

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: intent === "submit"
      ? selfService ? "workflows.performance.submitted" : "hr.performance.submitted"
      : selfService ? "workflows.performance.updated" : "hr.performance.drafted",
    module: selfService ? "workflows" : "management",
    entityType: "DailyPerformanceReport",
    entityId: report.id,
    description: `${intent === "submit" ? "Submitted" : "Saved"} daily performance for ${employee.fullName} (${department.name})`,
    oldValue: existing ? { status: existing.status } : undefined,
    newValue: { status: report.status, employeeId: employee.id, reportDate: data.reportDate.toISOString() },
    ipAddress,
  });

  const basePath = selfService ? "/workflows/performance" : "/management/performance";
  touchManagement(`${basePath}/${report.id}`);
  redirect(`${basePath}/${report.id}?saved=${intent}`);
}

function failureState(message: string, field: string): HrActionState {
  return { status: "error", message, fieldErrors: { [field]: [message] } };
}

export async function reviewPerformanceAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();

  const reportId = text(formData, "reportId");
  const decision = text(formData, "decision");
  const comment = text(formData, "comment");
  if (!hasPermission(user, "management.performance.review")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const report = await prisma.dailyPerformanceReport.findUnique({
    where: { id: reportId },
    include: { department: true, employee: { select: { fullName: true } } },
  });
  if (!report) return fieldError(t.management.errors.notFound);

  if (report.submittedById === user.id) {
    return fieldError(t.management.performance.cannotReviewOwn);
  }
  if (report.status !== "SUBMITTED") {
    return fieldError(t.management.performance.notSubmitted);
  }
  if (decision === "return" && comment.length < 3) {
    return { status: "error", fieldErrors: { comment: [t.management.validation.commentRequired] } };
  }
  if (decision !== "review" && decision !== "return") {
    return fieldError(t.management.errors.generic);
  }

  const nextStatus = decision === "review" ? "REVIEWED" : "RETURNED";
  await prisma.$transaction(async (tx) => {
    await tx.dailyPerformanceReport.update({
      where: { id: report.id },
      data: {
        status: nextStatus,
        reviewedById: user.id,
        reviewedAt: new Date(),
        managementComment: comment || report.managementComment,
      },
    });
    await tx.performanceReviewEvent.create({
      data: {
        reportId: report.id,
        actorId: user.id,
        action: nextStatus === "REVIEWED" ? "REVIEWED" : "RETURNED",
        fromStatus: report.status,
        toStatus: nextStatus,
        comment: comment || null,
      },
    });
  });

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: `hr.performance.${decision}`,
    module: "management",
    entityType: "DailyPerformanceReport",
    entityId: report.id,
    description: `Performance report for ${report.employee?.fullName ?? report.department.name}: ${decision}`,
    oldValue: { status: report.status },
    newValue: { status: nextStatus, comment: comment || null },
    ipAddress,
  });

  touchManagement(`/management/performance/${report.id}`);
  redirect(`/management/performance/${report.id}?saved=review`);
}

export async function createLeaveRequestAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  const { t } = await getDictionary();

  const schema = z.object({
    mode: z.enum(["self", "management", "department"]),
    employeeId: z.string().min(1),
    type: z.enum(LEAVE_TYPES),
    startDate: dateValue,
    endDate: dateValue,
    reason: z.string().trim().max(1000).optional(),
  });
  const parsed = schema.safeParse({
    mode: text(formData, "mode"),
    employeeId: text(formData, "employeeId"),
    type: text(formData, "type") || "ANNUAL",
    startDate: parseDateInput(formData.get("startDate")),
    endDate: parseDateInput(formData.get("endDate")),
    reason: optionalText(formData, "reason"),
  });
  if (!parsed.success) return toFieldErrors(parsed.error);
  const data = parsed.data;

  if (data.endDate < data.startDate) {
    return { status: "error", fieldErrors: { endDate: [t.management.validation.dateOrder] } };
  }

  const selfService = data.mode === "self";
  if (selfService && (data.employeeId !== user.employee?.id || !hasPermission(user, "workflows.leave.create") || !canUseEmployeeWorkflows(user))) {
    return fieldError(t.management.errors.notAllowed);
  }
  if (data.mode === "management" && (!hasDepartmentAccess(user, "management") || !hasPermission(user, "management.leave.request"))) {
    return fieldError(t.management.errors.notAllowed);
  }
  const departmentCodes = data.mode === "department" ? authorizedEmployeeDepartmentCodes(user) : [];
  if (data.mode === "department" && (!hasPermission(user, "workflows.leave.represent") || departmentCodes.length === 0)) {
    return fieldError(t.management.errors.notAllowed);
  }

  const employee = await prisma.employee.findUnique({
    where: { id: data.employeeId },
    include: { department: true },
  });
  if (!employee || employee.status !== "ACTIVE") {
    return fieldError(t.management.validation.notActiveEmployee);
  }
  if (data.mode === "department" && !departmentCodes.includes(employee.department.code)) {
    return failureState(t.management.leave.departmentOnly, "employeeId");
  }
  if (data.mode === "management" && !canRecordForEmployee(user, employee.department.code)) {
    return failureState(t.management.errors.notAllowed, "employeeId");
  }

  const request = await prisma.leaveRequest.create({
    data: {
      employeeId: employee.id,
      departmentId: employee.departmentId,
      submittedAt: new Date(),
      type: data.type,
      startDate: data.startDate,
      endDate: data.endDate,
      days: inclusiveDays(data.startDate, data.endDate),
      reason: data.reason ?? null,
      requestedById: user.id,
    },
  });

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: selfService ? "workflows.leave.requested" : data.mode === "department" ? "workflows.leave.department_requested" : "hr.leave.requested",
    module: selfService || data.mode === "department" ? "workflows" : "management",
    entityType: "LeaveRequest",
    entityId: request.id,
    description: `Leave request recorded for ${employee.fullName}`,
    newValue: {
      type: data.type,
      startDate: data.startDate.toISOString(),
      endDate: data.endDate.toISOString(),
      days: request.days,
    },
    ipAddress,
  });

  touchManagement();
  revalidatePath("/workflows/leave/department");
  redirect(`${selfService ? "/workflows/leave" : data.mode === "department" ? "/workflows/leave/department" : "/management/leave"}?saved=requested`);
}

export async function decideLeaveRequestAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  assertDepartmentAccess(user, "management");
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.leave.approve")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const requestId = text(formData, "requestId");
  const returnTo = decisionReturnPath(formData);
  const decision = text(formData, "decision");
  const note = text(formData, "decisionNote");

  const request = await prisma.leaveRequest.findUnique({
    where: { id: requestId },
    include: { employee: true },
  });
  if (!request) return fieldError(t.management.errors.notFound);
  if (request.requestedById === user.id && !canBypassMakerChecker(user)) {
    return fieldError(t.management.validation.sameApprover);
  }
  if (decision !== "approve" && decision !== "reject") return fieldError(t.management.errors.generic);
  if (request.status !== "PENDING") return fieldError(t.management.errors.generic);
  if (decision === "reject" && note.length < 3) {
    return { status: "error", fieldErrors: { decisionNote: [t.management.validation.commentRequired] } };
  }

  const status = decision === "approve" ? "APPROVED" : "REJECTED";
  const updated = await prisma.leaveRequest.updateMany({
    where: { id: request.id, status: "PENDING" },
    data: {
      status,
      decidedById: user.id,
      decidedAt: new Date(),
      decisionNote: note || null,
    },
  });
  if (updated.count === 0) return fieldError(t.management.errors.generic);

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: `hr.leave.${decision}`,
    module: "management",
    entityType: "LeaveRequest",
    entityId: request.id,
    description: `Leave request for ${request.employee.fullName}: ${decision}`,
    oldValue: { status: request.status },
    newValue: { status, note: note || null },
    ipAddress,
  });

  touchManagement();
  redirect(returnTo ?? "/management/leave?updated=1");
}
