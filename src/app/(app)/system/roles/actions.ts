"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { Dictionary } from "@/i18n";
import { clientInfoFromHeaders, requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac";
import { recordAudit } from "@/lib/audit";
import { getDictionary } from "@/lib/locale";
import type { AdminActionState } from "@/lib/system/form-state";

const KEY_PATTERN = /^[a-z][a-z0-9_]{2,39}$/;
const LOCKED_ROLE_KEY = "super_admin";

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function denied(t: Dictionary): AdminActionState {
  return { status: "error", message: t.system.roles.errors.denied };
}

function failure(message: string, fieldErrors?: AdminActionState["fieldErrors"]): AdminActionState {
  return { status: "error", message, fieldErrors };
}

function fromZod(error: z.ZodError): AdminActionState {
  return { status: "error", fieldErrors: error.flatten().fieldErrors };
}

async function auditIp(): Promise<string | null> {
  return clientInfoFromHeaders(await headers()).ipAddress ?? null;
}

function revalidateRoles(id?: string) {
  revalidatePath("/system/roles");
  revalidatePath("/system/users");
  revalidatePath("/dashboard");
  if (id) revalidatePath(`/system/roles/${id}`);
}

async function resolvePermissions(formData: FormData, t: Dictionary) {
  const ids = [...new Set(formData.getAll("permissions").map(String).filter(Boolean))];
  if (ids.length === 0) {
    return { error: failure(t.system.roles.errors.noPermissions) as AdminActionState };
  }
  const permissions = await prisma.permission.findMany({
    where: { id: { in: ids } },
    select: { id: true, key: true },
  });
  if (permissions.length !== ids.length) {
    return { error: failure(t.system.roles.errors.notFound) as AdminActionState };
  }
  return { permissions };
}

export async function createRoleAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  if (!hasPermission(user, "roles.manage")) return denied(t);
  const r = t.system.roles;

  const schema = z.object({
    key: z
      .string()
      .trim()
      .toLowerCase()
      .regex(KEY_PATTERN, r.errors.keyInvalid),
    name: z.string().trim().min(2, r.errors.nameRequired).max(120),
    nameSw: z.string().trim().min(2, r.errors.nameRequired).max(120),
    description: z.string().trim().max(400).optional(),
  });
  const parsed = schema.safeParse({
    key: text(formData, "key"),
    name: text(formData, "name"),
    nameSw: text(formData, "nameSw"),
    description: text(formData, "description") || undefined,
  });
  if (!parsed.success) return fromZod(parsed.error);

  const permissions = await resolvePermissions(formData, t);
  if ("error" in permissions && permissions.error) return permissions.error;

  const existing = await prisma.role.findUnique({
    where: { key: parsed.data.key },
    select: { id: true },
  });
  if (existing) return failure(r.errors.keyTaken, { key: [r.errors.keyTaken] });

  const duplicateName = await prisma.role.findFirst({
    where: { name: { equals: parsed.data.name, mode: "insensitive" } },
    select: { id: true },
  });
  if (duplicateName) {
    return failure(t.common.duplicateEntity, { name: [t.common.duplicateEntity] });
  }

  const created = await prisma.role.create({
    data: {
      key: parsed.data.key,
      name: parsed.data.name,
      nameSw: parsed.data.nameSw,
      description: parsed.data.description,
      isSystem: false,
      permissions: { create: permissions.permissions.map((permission) => ({ permissionId: permission.id })) },
    },
    select: { id: true },
  });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "system.role.create",
    module: "roles",
    entityType: "Role",
    entityId: created.id,
    description: `Created custom role profile ${parsed.data.key} with ${permissions.permissions.length} permissions.`,
    newValue: { key: parsed.data.key, permissions: permissions.permissions.map((p) => p.key) },
    ipAddress: await auditIp(),
  });

  revalidateRoles(created.id);
  redirect(`/system/roles/${created.id}?created=1`);
}

export async function updateRoleAction(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const [{ t }, user] = await Promise.all([getDictionary(), requireUser()]);
  if (!hasPermission(user, "roles.manage")) return denied(t);
  const r = t.system.roles;

  const id = text(formData, "id");
  const role = await prisma.role.findUnique({
    where: { id },
    include: { permissions: { include: { permission: { select: { key: true } } } } },
  });
  if (!role) return failure(r.errors.notFound);
  if (role.key === LOCKED_ROLE_KEY) return failure(r.errors.locked);

  const schema = z.object({
    name: z.string().trim().min(2, r.errors.nameRequired).max(120),
    nameSw: z.string().trim().min(2, r.errors.nameRequired).max(120),
    description: z.string().trim().max(400).optional(),
  });
  const parsed = schema.safeParse({
    name: text(formData, "name"),
    nameSw: text(formData, "nameSw"),
    description: text(formData, "description") || undefined,
  });
  if (!parsed.success) return fromZod(parsed.error);

  const permissions = await resolvePermissions(formData, t);
  if ("error" in permissions && permissions.error) return permissions.error;
  const nextKeys = new Set(permissions.permissions.map((permission) => permission.key));

  const holdsRole = await prisma.userRole.findUnique({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    select: { userId: true },
  });
  if (holdsRole && !nextKeys.has("roles.manage")) {
    const otherAdminRole = await prisma.userRole.findFirst({
      where: {
        userId: user.id,
        roleId: { not: role.id },
        role: { permissions: { some: { permission: { key: "roles.manage" } } } },
      },
      select: { roleId: true },
    });
    if (!otherAdminRole) return failure(r.errors.selfLockout);
  }

  const previousKeys = role.permissions.map((entry) => entry.permission.key);

  await prisma.$transaction([
    prisma.role.update({
      where: { id: role.id },
      data: {
        name: parsed.data.name,
        nameSw: parsed.data.nameSw,
        description: parsed.data.description ?? null,
      },
    }),
    prisma.rolePermission.deleteMany({ where: { roleId: role.id } }),
    prisma.rolePermission.createMany({
      data: permissions.permissions.map((permission) => ({
        roleId: role.id,
        permissionId: permission.id,
      })),
      skipDuplicates: true,
    }),
  ]);

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "system.role.update",
    module: "roles",
    entityType: "Role",
    entityId: role.id,
    description: `Updated role profile ${role.key} (${previousKeys.length} → ${nextKeys.size} permissions).`,
    oldValue: { permissions: previousKeys.sort() },
    newValue: { permissions: [...nextKeys].sort() },
    ipAddress: await auditIp(),
  });

  revalidateRoles(role.id);
  // A save from the register's dialog returns to the register so the dialog
  // closes; the full editor page keeps its saved confirmation.
  redirect(
    text(formData, "modal") === "1"
      ? "/system/roles?saved=1"
      : `/system/roles/${role.id}?saved=1`,
  );
}

export async function deleteRoleAction(formData: FormData): Promise<void> {
  const [, user] = await Promise.all([getDictionary(), requireUser()]);
  if (!hasPermission(user, "roles.manage")) {
    redirect("/system/roles?error=denied");
  }

  const id = text(formData, "id");
  const role = await prisma.role.findUnique({
    where: { id },
    include: { _count: { select: { users: true } } },
  });
  if (!role) redirect("/system/roles?error=missing");
  if (role.isSystem || role.key === LOCKED_ROLE_KEY) {
    redirect("/system/roles?error=system");
  }
  if (role._count.users > 0) {
    redirect(`/system/roles/${role.id}?error=members`);
  }

  await prisma.role.delete({ where: { id: role.id } });

  await recordAudit({
    actorId: user.id,
    actorEmail: user.email,
    action: "system.role.delete",
    module: "roles",
    entityType: "Role",
    entityId: role.id,
    description: `Deleted custom role profile ${role.key}.`,
    oldValue: { key: role.key, name: role.name },
    ipAddress: await auditIp(),
  });

  revalidateRoles();
  redirect("/system/roles?deleted=1");
}
