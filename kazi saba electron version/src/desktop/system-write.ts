/**
 * Offline administration writes for the Super Administrator module.
 *
 * The rules here mirror the website's `/system/users` and `/system/roles`
 * actions exactly, so a decision taken offline is either accepted by the server
 * unchanged or rejected with the same reason. Passwords never enter this
 * module: account creation and password resets stay on the website, where
 * bcrypt runs and the plaintext is never written to a device.
 */

export class SystemWriteError extends Error {
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "SystemWriteError";
    this.fieldErrors = fieldErrors;
  }
}

export const SUPER_ADMIN_ROLE_KEY = "super_admin";

/** Mirrors the website's assignable catalogue (`src/lib/roles.ts`). */
export const ASSIGNABLE_ROLE_KEYS = [
  "super_admin",
  "management_officer",
  "engineering_officer",
  "finance_officer",
  "chemical_store_officer",
  "procurement_officer",
  "gold_dealing_officer",
] as const;

export function isAssignableRoleKey(key: string): boolean {
  return (ASSIGNABLE_ROLE_KEYS as readonly string[]).includes(key);
}

export const USER_STATUSES = ["ACTIVE", "INVITED", "SUSPENDED"] as const;
export type DesktopSystemStatus = (typeof USER_STATUSES)[number];

const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const KEY_PATTERN = /^[a-z][a-z0-9_]{2,39}$/;
/** Same shape the website's zod `.email()` accepts: dot-separated labels and a letter TLD. */
const EMAIL_PATTERN = /^[A-Za-z0-9_'+-]+(\.[A-Za-z0-9_'+-]+)*@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

export type DesktopSystemUserInput = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  employeeNumber: string | null;
  status: DesktopSystemStatus;
  roleIds: string[];
};

export type DesktopSystemRoleInput = {
  id?: string;
  key?: string;
  name: string;
  nameSw: string;
  description: string | null;
  permissionIds: string[];
};

/** Trimmed text that reports an over-long value instead of silently truncating. */
function text(
  value: unknown,
  max: number,
  field: string,
  errors: Record<string, string[]>,
): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (trimmed.length > max) errors[field] = [`This field must be ${max} characters or fewer.`];
  return trimmed;
}

function optionalText(
  value: unknown,
  max: number,
  field: string,
  errors: Record<string, string[]>,
): string | null {
  const trimmed = text(value, max, field, errors);
  return trimmed.length > 0 ? trimmed : null;
}

function idList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value
    .map((entry) => (typeof entry === "string" ? entry.trim() : ""))
    .filter((entry) => entry.length > 0);
  return [...new Set(ids)].filter((entry) => ID_PATTERN.test(entry));
}

/** Validates an account form before it reaches SQLite and the outbox. */
export function parseSystemUserInput(input: unknown): DesktopSystemUserInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new SystemWriteError("Invalid account payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const id = text(raw.id, 64, "id", fieldErrors);
  if (!ID_PATTERN.test(id)) fieldErrors.id = ["Select a valid account."];
  const fullName = text(raw.fullName, 120, "fullName", fieldErrors);
  if (fullName.length < 3) fieldErrors.fullName = ["Enter the account holder's full name."];
  const email = text(raw.email, 160, "email", fieldErrors).toLowerCase();
  if (!EMAIL_PATTERN.test(email)) fieldErrors.email = ["Enter a valid email address."];
  const status = text(raw.status, 16, "status", fieldErrors) as DesktopSystemStatus;
  if (!USER_STATUSES.includes(status)) fieldErrors.status = ["Choose a valid account status."];
  const roleIds = idList(raw.roleIds);
  if (roleIds.length === 0) fieldErrors.roleIds = ["Select at least one role profile."];
  const phone = optionalText(raw.phone, 40, "phone", fieldErrors);
  const employeeNumber = optionalText(raw.employeeNumber, 40, "employeeNumber", fieldErrors);

  if (Object.keys(fieldErrors).length > 0) {
    throw new SystemWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    id,
    fullName,
    email,
    phone,
    employeeNumber,
    status,
    roleIds,
  };
}

/** Validates a role profile form (create needs a key; edit is locked on it). */
export function parseSystemRoleInput(
  input: unknown,
  mode: "create" | "update",
): DesktopSystemRoleInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new SystemWriteError("Invalid role payload");
  }
  const raw = input as Record<string, unknown>;
  const fieldErrors: Record<string, string[]> = {};

  const name = text(raw.name, 120, "name", fieldErrors);
  if (name.length < 2) fieldErrors.name = ["Enter the role name."];
  const nameSw = text(raw.nameSw, 120, "nameSw", fieldErrors);
  if (nameSw.length < 2) fieldErrors.nameSw = ["Enter the Swahili role name."];
  const description = optionalText(raw.description, 400, "description", fieldErrors);
  const permissionIds = idList(raw.permissionIds);
  if (permissionIds.length === 0) fieldErrors.permissionIds = ["Select at least one permission."];

  let id: string | undefined;
  let key: string | undefined;
  if (mode === "create") {
    key = text(raw.key, 40, "key", fieldErrors).toLowerCase();
    if (!KEY_PATTERN.test(key)) {
      fieldErrors.key = ["Use a lowercase key of 3–40 letters, digits or underscores."];
    }
  } else {
    id = text(raw.id, 64, "id", fieldErrors);
    if (!ID_PATTERN.test(id)) fieldErrors.id = ["Select a valid role profile."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new SystemWriteError("Please correct the highlighted fields.", fieldErrors);
  }

  return {
    id,
    key,
    name,
    nameSw,
    description,
    permissionIds,
  };
}

export type RoleAssignmentCheck = {
  /** Whether the signed-in user holds the Super Administrator role. */
  actorIsSuperAdmin: boolean;
  /** Whether the account being edited currently holds it. */
  targetIsSuperAdmin: boolean;
  /** Whether the submitted role selection holds it. */
  nextIsSuperAdmin: boolean;
  actorUserId: string;
  targetUserId: string;
  /** The account's stored status. */
  targetStatus: DesktopSystemStatus;
  /** The status being submitted. */
  nextStatus: DesktopSystemStatus;
  rolesChanged: boolean;
  /** ACTIVE accounts holding the Super Administrator role, including the target. */
  activeSuperAdmins: number;
};

/**
 * The website's account hand-over rules, applied before an offline decision is
 * queued: super-admin exclusivity, the self-guard and the last active
 * Super Administrator.
 */
export function roleAssignmentFailure(check: RoleAssignmentCheck): string | null {
  if ((check.targetIsSuperAdmin || check.nextIsSuperAdmin) && !check.actorIsSuperAdmin) {
    return "Only a Super Administrator can manage Super Administrator accounts.";
  }
  if (check.targetUserId === check.actorUserId) {
    if (check.rolesChanged) return "You cannot change your own roles.";
    if (check.nextStatus !== "ACTIVE") return "You cannot suspend your own account.";
  }
  if (
    check.targetIsSuperAdmin &&
    check.targetStatus === "ACTIVE" &&
    (!check.nextIsSuperAdmin || check.nextStatus !== "ACTIVE") &&
    check.activeSuperAdmins <= 1
  ) {
    return "At least one active Super Administrator must remain.";
  }
  return null;
}

/** Super Administrator is exclusive, exactly as on the website. */
export function violatesSuperAdminExclusivity(roleKeys: readonly string[]): boolean {
  const unique = [...new Set(roleKeys)];
  return unique.length > 1 && unique.includes(SUPER_ADMIN_ROLE_KEY);
}

export function userPatchFromInput(input: DesktopSystemUserInput): Record<string, unknown> {
  return {
    fullName: input.fullName,
    email: input.email,
    phone: input.phone,
    employeeNumber: input.employeeNumber,
    status: input.status,
  };
}

