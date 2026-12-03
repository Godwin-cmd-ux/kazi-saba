import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import type { SessionUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/rbac";
import type { DesktopOperation, DesktopOperationResult } from "./protocol";
import { serializeRow } from "./models";
import { recordSatisfiesPayload } from "./idempotency";
import { readableSelectFor, resourceDefinition } from "./resources";

type Validate = (
  definition: NonNullable<ReturnType<typeof resourceDefinition>>,
  payload: unknown,
  mode: "CREATE" | "UPDATE",
) =>
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; code: string; error: string };

const EMPLOYEE_FIELDS = [
  "fullName",
  "phone",
  "email",
  "dateOfBirth",
  "nidaNumber",
  "fromField",
  "relativeName",
  "relativePhone",
  "sponsor1Name",
  "sponsor1Phone",
  "sponsor2Name",
  "sponsor2Phone",
  "departmentId",
  "positionId",
  "supervisorId",
  "category",
  "salaryGrade",
  "basicSalaryTzs",
  "bankName",
  "bankAccount",
  "status",
  "archivedAt",
  "archiveReason",
  "hiredAt",
  "notes",
] as const;

function pickEmployeeFields(payload: unknown): Record<string, unknown> {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) return {};
  const allowed = new Set<string>(EMPLOYEE_FIELDS);
  return Object.fromEntries(
    Object.entries(payload as Record<string, unknown>).filter(
      ([key, value]) => allowed.has(key) && value !== undefined,
    ),
  );
}

function stripSensitive(
  data: Record<string, unknown>,
  canSeeSensitive: boolean,
): Record<string, unknown> {
  if (canSeeSensitive) return data;
  const result = { ...data };
  for (const field of ["basicSalaryTzs", "salaryGrade", "bankName", "bankAccount", "nidaNumber"]) {
    delete result[field];
  }
  return result;
}

function normalizedName(value: unknown): string {
  return String(value ?? "").trim().toLocaleLowerCase("en").replace(/\s+/g, " ");
}

function normalizedPhone(value: unknown): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length === 10 && digits.startsWith("0") ? `255${digits.slice(1)}` : digits;
}

function normalizedNida(value: unknown): string {
  return String(value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

async function findDuplicate(
  data: Record<string, unknown>,
  exceptId?: string,
): Promise<boolean> {
  const fullName = normalizedName(data.fullName);
  const phone = normalizedPhone(data.phone);
  const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : null;
  const nida = normalizedNida(data.nidaNumber);
  const dateOfBirth = data.dateOfBirth instanceof Date ? data.dateOfBirth.toISOString().slice(0, 10) : null;

  if (!fullName || !phone) return false;
  const candidates = await prisma.employee.findMany({
    where: {
      ...(exceptId ? { id: { not: exceptId } } : {}),
      OR: [
        { phone: typeof data.phone === "string" ? data.phone : undefined },
        ...(email ? [{ email }] : []),
        ...(nida ? [{ nidaNumber: String(data.nidaNumber) }] : []),
      ],
    },
    select: { id: true, fullName: true, phone: true, email: true, nidaNumber: true, dateOfBirth: true },
    take: 50,
  });
  if (candidates.some((candidate) => normalizedName(candidate.fullName) === fullName && normalizedPhone(candidate.phone) === phone)) {
    return true;
  }
  if (email && candidates.some((candidate) => candidate.email?.trim().toLowerCase() === email)) {
    return true;
  }
  if (nida && candidates.some((candidate) => normalizedNida(candidate.nidaNumber) === nida)) {
    return true;
  }
  if (
    dateOfBirth &&
    candidates.some(
      (candidate) =>
        normalizedName(candidate.fullName) === fullName &&
        (candidate.dateOfBirth ? candidate.dateOfBirth.toISOString().slice(0, 10) : null) === dateOfBirth,
    )
  ) {
    return true;
  }
  // Name+phone may be stored with a different formatted phone; fall back to a
  // broader name search rather than allowing an obvious duplicate.
  const sameName = await prisma.employee.findMany({
    where: { ...(exceptId ? { id: { not: exceptId } } : {}), fullName: { equals: String(data.fullName ?? ""), mode: "insensitive" } },
    select: { phone: true },
    take: 50,
  });
  return sameName.some((candidate) => normalizedPhone(candidate.phone) === phone);
}

async function validateReferences(data: Record<string, unknown>): Promise<string | null> {
  const departmentId = String(data.departmentId ?? "");
  const department = await prisma.department.findUnique({ where: { id: departmentId }, select: { id: true } });
  if (!department) return "Select a valid department.";
  if (data.positionId) {
    const position = await prisma.position.findUnique({ where: { id: String(data.positionId) }, select: { id: true } });
    if (!position) return "Select a valid position.";
  }
  if (data.supervisorId) {
    const supervisor = await prisma.employee.findUnique({
      where: { id: String(data.supervisorId) },
      select: { status: true },
    });
    if (!supervisor || supervisor.status !== "ACTIVE") return "Select a valid supervisor.";
  }
  return null;
}

function rejected(operation: DesktopOperation, code: string, error: string): DesktopOperationResult {
  return { id: operation.id, status: "rejected", error, code } as DesktopOperationResult;
}

/**
 * Employee writes from the desktop go through the same domain rules as the
 * website: reference validation, duplicate prevention, sensitive-field
 * permission, employment events, and keep-both conflict handling (handled by
 * the generic version check before this runs).
 */
export async function applyEmployeeOperation(
  user: SessionUser,
  operation: DesktopOperation,
  validate: Validate,
): Promise<DesktopOperationResult> {
  const definition = resourceDefinition("Employee");
  if (!definition?.write) return rejected(operation, "READ_ONLY_RESOURCE", "Employee writes are unavailable");

  if (operation.type === "DELETE") {
    return rejected(operation, "DELETE_NOT_SUPPORTED", "Employees are archived, not deleted.");
  }
  if (operation.type === "CREATE" && !hasPermission(user, "management.employees.create")) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to register employees.");
  }
  const archiveIntent =
    operation.type === "UPDATE" &&
    typeof operation.payload === "object" &&
    operation.payload !== null &&
    (operation.payload as Record<string, unknown>).status === "ARCHIVED";
  if (
    operation.type === "UPDATE" &&
    !hasPermission(user, "management.employees.edit") &&
    !(archiveIntent && hasPermission(user, "management.employees.archive"))
  ) {
    return rejected(operation, "FORBIDDEN", "You are not allowed to edit employees.");
  }

  const canSeeSensitive = hasPermission(user, "management.sensitive.view");
  const picked = pickEmployeeFields(operation.payload);
  const validation = validate(definition, picked, operation.type);
  if (!validation.ok) return rejected(operation, validation.code, validation.error);
  const data = stripSensitive(validation.data, canSeeSensitive);

  try {
    if (operation.type === "CREATE") {
      const referenceError = await validateReferences(data);
      if (referenceError) return rejected(operation, "VALIDATION", referenceError);
      if (await findDuplicate(data)) {
        return rejected(operation, "DUPLICATE_EMPLOYEE", "A matching employee already exists.");
      }
      // An offline session can register and archive before synchronizing; the
      // outbox then coalesces both into this single CREATE.
      const wantsArchive = data.status === "ARCHIVED";
      if (wantsArchive && !hasPermission(user, "management.employees.archive")) {
        return rejected(operation, "FORBIDDEN", "You are not allowed to archive employees.");
      }
      const created = await prisma.$transaction(async (tx) => {
        const employee = await tx.employee.create({
          data: {
            id: operation.recordId,
            fullName: String(data.fullName),
            phone: String(data.phone),
            email: (data.email as string | null) ?? null,
            dateOfBirth: (data.dateOfBirth as Date | null) ?? null,
            nidaNumber: (data.nidaNumber as string | null) ?? null,
            fromField: (data.fromField as string | null) ?? null,
            relativeName: (data.relativeName as string | null) ?? null,
            relativePhone: (data.relativePhone as string | null) ?? null,
            sponsor1Name: (data.sponsor1Name as string | null) ?? null,
            sponsor1Phone: (data.sponsor1Phone as string | null) ?? null,
            sponsor2Name: (data.sponsor2Name as string | null) ?? null,
            sponsor2Phone: (data.sponsor2Phone as string | null) ?? null,
            departmentId: String(data.departmentId),
            positionId: (data.positionId as string | null) ?? null,
            supervisorId: (data.supervisorId as string | null) ?? null,
            category: (data.category as "PERMANENT" | "FIXED_TERM" | "PROBATION") ?? "PERMANENT",
            salaryGrade: (data.salaryGrade as string | null) ?? null,
            basicSalaryTzs: data.basicSalaryTzs === undefined || data.basicSalaryTzs === null ? null : String(data.basicSalaryTzs),
            bankName: (data.bankName as string | null) ?? null,
            bankAccount: (data.bankAccount as string | null) ?? null,
            status: wantsArchive ? "ARCHIVED" : "ACTIVE",
            archivedAt: wantsArchive ? new Date() : null,
            archiveReason: wantsArchive
              ? ((data.archiveReason as string | null) ?? "Archived from desktop")
              : null,
            hiredAt: data.hiredAt as Date,
            notes: (data.notes as string | null) ?? null,
            createdById: user.id,
          },
        });
        await tx.employmentEvent.create({
          data: {
            employeeId: employee.id,
            type: "JOINED",
            summary: "Employee registered from desktop",
            effectiveDate: employee.hiredAt,
          },
        });
        if (wantsArchive) {
          await tx.employmentEvent.create({
            data: {
              employeeId: employee.id,
              type: "ARCHIVED",
              summary: "Employee archived from desktop",
              effectiveDate: new Date(),
            },
          });
        }
        return employee;
      });
      await recordAudit({
        actorId: user.id,
        actorEmail: user.email,
        action: "hr.employee.created",
        module: "management",
        entityType: "Employee",
        entityId: created.id,
        description: `Registered employee ${created.fullName} from desktop synchronization`,
        newValue: { departmentId: created.departmentId, category: created.category },
      });
      const readable = await prisma.employee.findUnique({
        where: { id: created.id },
        select: readableSelectFor(user, definition),
      });
      return {
        id: operation.id,
        status: "applied",
        record: readable ? serializeRow("Employee", readable) : null,
      } as DesktopOperationResult;
    }

    // UPDATE (including archive, which is a status change on the same record).
    const existing = await prisma.employee.findUnique({ where: { id: operation.recordId } });
    if (!existing) {
      return { id: operation.id, status: "conflict", record: null, code: "MISSING_RECORD" } as DesktopOperationResult;
    }
    // A retried edit whose change already landed is a duplicate, not a conflict.
    if (recordSatisfiesPayload(existing as unknown as Record<string, unknown>, picked)) {
      const current = await prisma.employee.findUnique({
        where: { id: existing.id },
        select: readableSelectFor(user, definition),
      });
      return {
        id: operation.id,
        status: "duplicate",
        record: current ? serializeRow("Employee", current) : null,
      } as DesktopOperationResult;
    }
    if (existing.status === "ARCHIVED") {
      return rejected(operation, "ARCHIVED", "Archived employees cannot be edited.");
    }
    if (operation.baseVersion) {
      const cloudVersion = existing.updatedAt.toISOString();
      if (cloudVersion !== operation.baseVersion) {
        const current = await prisma.employee.findUnique({
          where: { id: existing.id },
          select: readableSelectFor(user, definition),
        });
        return {
          id: operation.id,
          status: "conflict",
          record: current ? serializeRow("Employee", current) : null,
          error: "The cloud record changed after this desktop edited it",
          code: "VERSION_MISMATCH",
        } as DesktopOperationResult;
      }
    }

    const isArchive = data.status === "ARCHIVED";
    if (isArchive && !hasPermission(user, "management.employees.archive")) {
      return rejected(operation, "FORBIDDEN", "You are not allowed to archive employees.");
    }

    // A partial edit (an archive, for example) carries only the changed
    // columns, so the stored values fill the rest: otherwise the department
    // check would fail on an update that never touched the department.
    const merged = { ...existing, ...data };
    const referenceError = await validateReferences(merged);
    if (referenceError) return rejected(operation, "VALIDATION", referenceError);
    if (await findDuplicate(merged, existing.id)) {
      return rejected(operation, "DUPLICATE_EMPLOYEE", "A matching employee already exists.");
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (isArchive) {
        const archived = await tx.employee.update({
          where: { id: existing.id },
          data: {
            status: "ARCHIVED",
            archivedAt: data.archivedAt instanceof Date ? data.archivedAt : new Date(),
            archiveReason: (data.archiveReason as string | null) ?? "Archived from desktop",
          },
        });
        await tx.employmentContract.updateMany({
          where: { employeeId: archived.id, status: "ACTIVE" },
          data: { status: "TERMINATED" },
        });
        await tx.employmentEvent.create({
          data: {
            employeeId: archived.id,
            type: "ARCHIVED",
            summary: archived.archiveReason ?? "Archived",
            effectiveDate: new Date(),
          },
        });
        return archived;
      }
      const changed = await tx.employee.update({
        where: { id: existing.id },
        data: {
          ...data,
          ...(data.dateOfBirth !== undefined ? { dateOfBirth: data.dateOfBirth as Date | null } : {}),
          ...(data.hiredAt !== undefined ? { hiredAt: data.hiredAt as Date } : {}),
          ...(data.basicSalaryTzs !== undefined && data.basicSalaryTzs !== null
            ? { basicSalaryTzs: String(data.basicSalaryTzs) }
            : {}),
        },
      });
      await tx.user.updateMany({
        where: { employeeId: changed.id },
        data: { departmentId: changed.departmentId, positionId: changed.positionId },
      });
      if (existing.departmentId !== changed.departmentId) {
        await tx.employmentEvent.create({
          data: {
            employeeId: changed.id,
            type: "TRANSFERRED",
            summary: "Department changed from desktop",
            effectiveDate: new Date(),
          },
        });
      }
      return changed;
    });

    await recordAudit({
      actorId: user.id,
      actorEmail: user.email,
      action: isArchive ? "hr.employee.archived" : "hr.employee.updated",
      module: "management",
      entityType: "Employee",
      entityId: updated.id,
      description: `${isArchive ? "Archived" : "Updated"} employee ${updated.fullName} from desktop synchronization`,
      oldValue: { status: existing.status, departmentId: existing.departmentId },
      newValue: { status: updated.status, departmentId: updated.departmentId },
    });
    const readable = await prisma.employee.findUnique({
      where: { id: updated.id },
      select: readableSelectFor(user, definition),
    });
    return {
      id: operation.id,
      status: "applied",
      record: readable ? serializeRow("Employee", readable) : null,
    } as DesktopOperationResult;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") return rejected(operation, "DUPLICATE_EMPLOYEE", "A matching employee already exists.");
      if (error.code === "P2003") return rejected(operation, "FOREIGN_KEY_VIOLATION", "A related record is missing.");
    }
    console.error("[desktop-sync] employee write failed", error);
    return { id: operation.id, status: "retry", error: "The server could not apply this employee change yet" } as DesktopOperationResult;
  }
}
