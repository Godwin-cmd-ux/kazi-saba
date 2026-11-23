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
import type { HrActionState } from "@/lib/hr/form-state";
import { fileFromFormData, storeHrFile } from "@/lib/hr/documents";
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
  revalidatePath("/dashboard");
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
  const department = await prisma.department.findUnique({ where: { id: data.departmentId } });
  if (!department) {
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

export async function createEmployeeAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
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
  const employee = await prisma.$transaction(async (tx) => {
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
  const updated = await prisma.employee.update({
    where: { id: existing.id },
    data: {
      fullName: data.fullName,
      phone: data.phone,
      email: data.email ?? null,
      dateOfBirth: data.dateOfBirth ?? null,
      fromField: data.fromField ?? null,
      relativeName: data.relativeName ?? null,
      relativePhone: data.relativePhone ?? null,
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

  if (existing.departmentId !== data.departmentId) {
    await prisma.employmentEvent.create({
      data: {
        employeeId: updated.id,
        type: "TRANSFERRED",
        summary: "Department changed",
        effectiveDate: todayUtc(),
      },
    });
  }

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

  await prisma.$transaction([
    prisma.employee.update({
      where: { id: employee.id },
      data: {
        status: "ARCHIVED",
        archivedAt: new Date(),
        archiveReason: reason,
      },
    }),
    prisma.employmentContract.updateMany({
      where: { employeeId: employee.id, status: "ACTIVE" },
      data: { status: "TERMINATED" },
    }),
    prisma.employmentEvent.create({
      data: {
        employeeId: employee.id,
        type: "ARCHIVED",
        summary: reason,
        effectiveDate: todayUtc(),
      },
    }),
  ]);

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
  if (!hasPermission(user, "management.performance.submit")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const reportId = optionalText(formData, "reportId");
  const intent = text(formData, "intent") === "submit" ? "submit" : "draft";

  const parsed = performanceSchema.safeParse({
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

  const department = await prisma.department.findUnique({ where: { id: data.departmentId } });
  if (!department) {
    return { status: "error", fieldErrors: { departmentId: [t.management.validation.departmentRequired] } };
  }

  if (reportId) {
    const existing = await prisma.dailyPerformanceReport.findUnique({ where: { id: reportId } });
    if (!existing) return fieldError(t.management.errors.notFound);
    if (existing.status !== "DRAFT" || existing.submittedById !== user.id) {
      return fieldError(t.management.errors.notAllowed);
    }

    const updated = await prisma.dailyPerformanceReport.update({
      where: { id: existing.id },
      data: {
        departmentId: data.departmentId,
        reportDate: data.reportDate,
        workCompleted: data.workCompleted,
        activities: data.activities ?? null,
        achievements: data.achievements ?? null,
        challenges: data.challenges ?? null,
        ...(intent === "submit"
          ? { status: "SUBMITTED" as const, submittedAt: new Date() }
          : {}),
      },
    });

    const ipAddress = await auditContext();
    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: intent === "submit" ? "hr.performance.submitted" : "hr.performance.updated",
      module: "management",
      entityType: "DailyPerformanceReport",
      entityId: updated.id,
      description:
        intent === "submit"
          ? `Submitted daily performance for ${department.name}`
          : `Updated performance draft for ${department.name}`,
      oldValue: { status: existing.status },
      newValue: { status: updated.status, reportDate: data.reportDate.toISOString() },
      ipAddress,
    });

    touchManagement(`/management/performance/${updated.id}`);
    redirect(`/management/performance/${updated.id}?saved=${intent}`);
  }

  const file = fileFromFormData(formData, "document");
  const stored = await storeHrFile(file, t);
  if (!stored.ok) return fieldError(stored.error);

  const report = await prisma.$transaction(async (tx) => {
    const created = await tx.dailyPerformanceReport.create({
      data: {
        departmentId: data.departmentId,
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
    if (stored.upload) {
      await tx.hrDocument.create({
        data: {
          title: "Daily performance attachment",
          ...stored.upload,
          performanceReportId: created.id,
          uploadedById: user.id,
        },
      });
    }
    return created;
  });

  const ipAddress = await auditContext();
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: intent === "submit" ? "hr.performance.submitted" : "hr.performance.drafted",
    module: "management",
    entityType: "DailyPerformanceReport",
    entityId: report.id,
    description:
      intent === "submit"
        ? `Submitted daily performance for ${department.name}`
        : `Saved performance draft for ${department.name}`,
    newValue: { status: report.status, reportDate: data.reportDate.toISOString() },
    ipAddress,
  });

  touchManagement(`/management/performance/${report.id}`);
  redirect(`/management/performance/${report.id}?saved=${intent}`);
}

export async function reviewPerformanceAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  const { t } = await getDictionary();

  const reportId = text(formData, "reportId");
  const decision = text(formData, "decision");
  const comment = text(formData, "comment");

  const report = await prisma.dailyPerformanceReport.findUnique({
    where: { id: reportId },
    include: { department: true },
  });
  if (!report) return fieldError(t.management.errors.notFound);

  if (report.submittedById === user.id) {
    return fieldError(t.management.performance.cannotReviewOwn);
  }
  if (report.status === "DRAFT") {
    return fieldError(t.management.performance.notSubmitted);
  }

  if (decision === "review") {
    if (!hasPermission(user, "management.performance.review")) {
      return fieldError(t.management.errors.notAllowed);
    }
    if (report.status !== "SUBMITTED") return fieldError(t.management.errors.generic);
    await prisma.dailyPerformanceReport.update({
      where: { id: report.id },
      data: {
        status: "REVIEWED",
        reviewedById: user.id,
        reviewedAt: new Date(),
        managementComment: comment || report.managementComment,
      },
    });
  } else if (decision === "approve") {
    if (!hasPermission(user, "management.performance.approve")) {
      return fieldError(t.management.errors.notAllowed);
    }
    if (report.status !== "REVIEWED") return fieldError(t.management.errors.generic);
    await prisma.dailyPerformanceReport.update({
      where: { id: report.id },
      data: {
        status: "APPROVED",
        reviewedById: user.id,
        reviewedAt: new Date(),
        managementComment: comment || report.managementComment,
      },
    });
  } else if (decision === "return") {
    if (!hasPermission(user, "management.performance.review")) {
      return fieldError(t.management.errors.notAllowed);
    }
    if (report.status !== "SUBMITTED" && report.status !== "REVIEWED") {
      return fieldError(t.management.errors.generic);
    }
    if (comment.length < 3) {
      return { status: "error", fieldErrors: { comment: [t.management.validation.commentRequired] } };
    }
    await prisma.dailyPerformanceReport.update({
      where: { id: report.id },
      data: {
        status: "RETURNED",
        reviewedById: user.id,
        reviewedAt: new Date(),
        managementComment: comment,
      },
    });
  } else {
    return fieldError(t.management.errors.generic);
  }

  const ipAddress = await auditContext();
  const nextStatus =
    decision === "review" ? "REVIEWED" : decision === "approve" ? "APPROVED" : "RETURNED";
  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: `hr.performance.${decision}`,
    module: "management",
    entityType: "DailyPerformanceReport",
    entityId: report.id,
    description: `Performance report for ${report.department.name}: ${decision}`,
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
  if (!hasPermission(user, "management.leave.request")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const schema = z.object({
    employeeId: z.string().min(1),
    type: z.enum(LEAVE_TYPES),
    startDate: dateValue,
    endDate: dateValue,
    reason: z.string().trim().max(1000).optional(),
  });
  const parsed = schema.safeParse({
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

  const employee = await prisma.employee.findUnique({ where: { id: data.employeeId } });
  if (!employee || employee.status !== "ACTIVE") {
    return fieldError(t.management.validation.notActiveEmployee);
  }

  const request = await prisma.leaveRequest.create({
    data: {
      employeeId: employee.id,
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
    action: "hr.leave.requested",
    module: "management",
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
  redirect(`/management/leave?saved=requested`);
}

export async function decideLeaveRequestAction(
  _previous: HrActionState,
  formData: FormData,
): Promise<HrActionState> {
  const user = await requireUser();
  const { t } = await getDictionary();
  if (!hasPermission(user, "management.leave.approve")) {
    return fieldError(t.management.errors.notAllowed);
  }

  const requestId = text(formData, "requestId");
  const decision = text(formData, "decision");
  const note = text(formData, "decisionNote");

  const request = await prisma.leaveRequest.findUnique({
    where: { id: requestId },
    include: { employee: true },
  });
  if (!request) return fieldError(t.management.errors.notFound);
  if (request.status !== "PENDING") return fieldError(t.management.errors.generic);
  if (decision === "reject" && note.length < 3) {
    return { status: "error", fieldErrors: { decisionNote: [t.management.validation.commentRequired] } };
  }

  const status = decision === "approve" ? "APPROVED" : "REJECTED";
  await prisma.leaveRequest.update({
    where: { id: request.id },
    data: {
      status,
      decidedById: user.id,
      decidedAt: new Date(),
      decisionNote: note || null,
    },
  });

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
  redirect(`/management/leave?updated=1`);
}
