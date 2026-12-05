"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Plus, ShieldCheck, Trash2, UserPlus, Users2 } from "lucide-react";
import type { Dictionary, Locale } from "@/i18n";
import { ASSIGNABLE_ROLE_KEYS, SUPER_ADMIN_ROLE_KEY } from "@/lib/roles";
import { desktopBridge } from "@/lib/desktop/bridge";
import { ReportPageHeader, PageHeader } from "@/components/ui/page-header";
import { Table, Td, Th, Tr } from "@/components/ui/data-table";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { StatusBadge, Badge, type StatusKey } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FormAlert } from "@/components/ui/alert";
import { buttonClasses } from "@/components/ui/button";

/**
 * Super Administrator module on the desktop.
 *
 * Everything here is only rendered when the Electron bridge is present; on the
 * website the page passes its normal server-rendered content as `fallback`, so
 * the web experience is untouched. Reads come from the local snapshot and
 * writes queue through the outbox; account creation and password resets stay on
 * the website because they need the server's password hashing.
 */

const PAGE_SIZE = 12;
const isAssignableRole = (key: string) => (ASSIGNABLE_ROLE_KEYS as readonly string[]).includes(key);
const MODULE_ORDER = [
  "dashboard",
  "management",
  "engineering",
  "chemical",
  "finance",
  "procurement",
  "gold",
  "approvals",
  "reports",
  "audit",
  "users",
  "roles",
  "settings",
  "system",
];

const STATUS_BADGE: Record<"ACTIVE" | "INVITED" | "SUSPENDED", StatusKey> = {
  ACTIVE: "active",
  INVITED: "pending",
  SUSPENDED: "inactive",
};

type LocalUser = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  employeeNumber: string;
  status: "ACTIVE" | "INVITED" | "SUSPENDED";
  departmentName: string;
  roleIds: string[];
  roleKeys: string[];
};

type LocalRole = {
  id: string;
  key: string;
  name: string;
  nameSw: string;
  description: string;
  isSystem: boolean;
  userCount: number;
  permissionCount: number;
  permissionIds: string[];
};

type LocalPermission = { id: string; key: string; label: string; module: string };

type LocalAdmin = {
  users: LocalUser[];
  roles: LocalRole[];
  permissions: LocalPermission[];
};

const str = (value: unknown) => (typeof value === "string" ? value : "");

function useLocalAdmin() {
  const [data, setData] = useState<LocalAdmin | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const bridge = desktopBridge();
    if (!bridge) return;
    try {
      const [users, roles, permissions, departments, membership] = await Promise.all([
        bridge.listRecords({ resource: "User", limit: 5_000 }),
        bridge.listRecords({ resource: "Role", limit: 500 }),
        bridge.listRecords({ resource: "Permission", limit: 5_000 }),
        bridge.listRecords({ resource: "Department", limit: 500 }),
        bridge.listSystemMembership(),
      ]);
      const departmentNames = new Map(departments.map((row) => [str(row.id), str(row.name)]));
      const catalogue: LocalPermission[] = permissions
        .map((row) => ({
          id: str(row.id),
          key: str(row.key),
          label: str(row.label) || str(row.key),
          module: str(row.module),
        }))
        .sort((a, b) => a.module.localeCompare(b.module) || a.key.localeCompare(b.key));
      const rolePermissions = new Map<string, string[]>();
      for (const entry of membership.rolePermissions) {
        const list = rolePermissions.get(entry.roleId) ?? [];
        list.push(entry.permissionId);
        rolePermissions.set(entry.roleId, list);
      }
      const userRoles = new Map<string, string[]>();
      for (const entry of membership.userRoles) {
        const list = userRoles.get(entry.userId) ?? [];
        list.push(entry.roleId);
        userRoles.set(entry.userId, list);
      }

      const roleRows: LocalRole[] = roles
        .map((row) => {
          const id = str(row.id);
          const permissionIds = rolePermissions.get(id) ?? [];
          return {
            id,
            key: str(row.key),
            name: str(row.name),
            nameSw: str(row.nameSw),
            description: str(row.description),
            isSystem: row.isSystem === true,
            permissionCount: permissionIds.length,
            permissionIds,
            userCount: membership.userRoles.filter((entry) => entry.roleId === id).length,
          };
        })
        .sort((a, b) => Number(b.isSystem) - Number(a.isSystem) || a.name.localeCompare(b.name));

      const roleById = new Map(roleRows.map((role) => [role.id, role]));
      const userRows: LocalUser[] = users
        .map((row) => {
          const id = str(row.id);
          const roleIds = userRoles.get(id) ?? [];
          return {
            id,
            fullName: str(row.fullName),
            email: str(row.email),
            phone: str(row.phone),
            employeeNumber: str(row.employeeNumber),
            status: (str(row.status) || "ACTIVE") as LocalUser["status"],
            departmentName: departmentNames.get(str(row.departmentId)) ?? "",
            roleIds,
            roleKeys: roleIds.map((roleId) => roleById.get(roleId)?.key ?? "").filter(Boolean),
          };
        })
        .sort((a, b) => a.status.localeCompare(b.status) || a.fullName.localeCompare(b.fullName));

      setData({ users: userRows, roles: roleRows, permissions: catalogue });
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Local accounts could not be read.");
    }
  }, []);

  useEffect(() => {
    if (!desktopBridge()) return;
    void reload();
  }, [reload]);

  return { data, error, reload };
}

function roleLabel(role: LocalRole, locale: Locale): string {
  return locale === "sw" ? role.nameSw || role.name : role.name;
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export function DesktopUsersPanel({
  t,
  locale,
  fallback,
}: {
  t: Dictionary;
  locale: Locale;
  fallback: ReactNode;
}) {
  const bridge = desktopBridge();
  const { data, error } = useLocalAdmin();
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const u = t.system.users;

  // An empty mirror is what a desktop holds before its first snapshot. The
  // server rows are shown instead of “no accounts”, which would be untrue.
  if (!bridge || !data || data.users.length === 0) return <>{fallback}</>;

  const filtered = data.users.filter((user) => {
    if (statusFilter && user.status !== statusFilter) return false;
    if (roleFilter && !user.roleKeys.includes(roleFilter)) return false;
    const term = query.trim().toLowerCase();
    if (!term) return true;
    return [user.fullName, user.email, user.phone, user.employeeNumber]
      .join(" ")
      .toLowerCase()
      .includes(term);
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const rows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const roleById = new Map(data.roles.map((role) => [role.id, role]));

  return (
    <div className="mx-auto max-w-[1200px] space-y-5">
      <ReportPageHeader
        eyebrow={t.system.eyebrow}
        title={u.title}
        printTitle={u.title}
        printLabel={t.common.print}
        printFilters={[]}
        description={u.body}
        backHref="/dashboard"
        backLabel={t.system.back}
        actions={
          <Link href="/system/users/new" className={buttonClasses()}>
            <Plus className="h-4 w-4" aria-hidden />
            {u.newUser}
          </Link>
        }
      />

      {error ? <FormAlert tone="error">{error}</FormAlert> : null}

      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <Input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
          placeholder={u.searchPlaceholder}
          aria-label={u.searchPlaceholder}
          className="sm:max-w-xs"
        />
        <Select
          value={roleFilter}
          onChange={(event) => {
            setRoleFilter(event.target.value);
            setPage(1);
          }}
          aria-label={u.allRoles}
          className="sm:w-56"
        >
          <option value="">{u.allRoles}</option>
          {data.roles
            .filter((role) => isAssignableRole(role.key))
            .map((role) => (
            <option key={role.key} value={role.key}>
              {roleLabel(role, locale)}
            </option>
          ))}
        </Select>
        <Select
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            setPage(1);
          }}
          aria-label={u.allStatuses}
          className="sm:w-44"
        >
          <option value="">{u.allStatuses}</option>
          <option value="ACTIVE">{u.statuses.ACTIVE}</option>
          <option value="INVITED">{u.statuses.INVITED}</option>
          <option value="SUSPENDED">{u.statuses.SUSPENDED}</option>
        </Select>
        <p className="text-[12px] text-muted sm:ml-auto">
          <span className="font-semibold text-navy">{filtered.length}</span> {u.total}
        </p>
      </div>

      <section className="card overflow-hidden">
        {rows.length === 0 ? (
          <EmptyState icon={Users2} title={u.empty} body={u.emptyBody} />
        ) : (
          <Table minWidth="min-w-[960px]">
            <thead>
              <tr>
                <Th>{u.columns.user}</Th>
                <Th>{u.columns.roles}</Th>
                <Th>{u.columns.status}</Th>
                <Th align="right">{u.columns.actions}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <Tr key={row.id}>
                  <Td>
                    <span className="font-semibold text-navy">{row.fullName}</span>
                    <p className="mt-0.5 text-[11.5px] text-muted">
                      {row.email}
                      {row.departmentName ? ` · ${row.departmentName}` : ""}
                    </p>
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {row.roleIds.map((roleId) => {
                        const role = roleById.get(roleId);
                        if (!role) return null;
                        return (
                          <span
                            key={roleId}
                            className="rounded-full bg-canvas px-2 py-0.5 text-[10.5px] font-semibold text-muted ring-1 ring-inset ring-line"
                          >
                            {roleLabel(role, locale)}
                          </span>
                        );
                      })}
                      {row.roleKeys.length === 0 ? (
                        <span className="text-[11.5px] text-muted">—</span>
                      ) : null}
                    </div>
                  </Td>
                  <Td>
                    <StatusBadge status={STATUS_BADGE[row.status]} label={u.statuses[row.status]} />
                  </Td>
                  <Td align="right">
                    <Link
                      href={`/system/users/${row.id}`}
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      {u.manage}
                    </Link>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}

        {totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-[12px] text-muted">
            <button
              type="button"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
              disabled={current <= 1}
              onClick={() => setPage(current - 1)}
            >
              {t.common.previous}
            </button>
            <span>
              {current} / {totalPages}
            </span>
            <button
              type="button"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
              disabled={current >= totalPages}
              onClick={() => setPage(current + 1)}
            >
              {t.common.next}
            </button>
          </div>
        ) : null}
      </section>

      <p className="text-[12px] text-muted">
        {u.desktopRolesLink}{" "}
        <Link href="/system/roles" className="font-semibold text-navy hover:underline">
          {t.system.roles.title}
        </Link>
        . {u.desktopCreateHint}
      </p>
    </div>
  );
}

export function DesktopUserEditor({
  t,
  locale,
  userId,
  fallback,
  embedded = false,
  returnHref,
}: {
  t: Dictionary;
  locale: Locale;
  userId: string;
  fallback: ReactNode;
  /** Rendered inside a dialog, where the page header would repeat the title. */
  embedded?: boolean;
  /** Where to go after a successful save; set by the dialog to close it. */
  returnHref?: string;
}) {
  const router = useRouter();
  const bridge = desktopBridge();
  const { data, error, reload } = useLocalAdmin();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [fields, setFields] = useState<{
    fullName: string;
    email: string;
    phone: string;
    employeeNumber: string;
    status: LocalUser["status"];
    roleIds: string[];
  } | null>(null);

  const user = data?.users.find((entry) => entry.id === userId) ?? null;
  const roleIdsKey = user ? [...user.roleIds].sort().join(",") : "";

  useEffect(() => {
    if (!user) return;
    setFields({
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      employeeNumber: user.employeeNumber,
      status: user.status,
      roleIds: [...user.roleIds].sort(),
    });
    // Re-seed the form only when the stored account changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, roleIdsKey]);

  if (!bridge || !data || !user || !fields) return <>{fallback}</>;

  const u = t.system.users;
  const superAdminRoleId = data.roles.find((role) => role.key === SUPER_ADMIN_ROLE_KEY)?.id;
  const superAdminSelected = Boolean(superAdminRoleId && fields.roleIds.includes(superAdminRoleId));

  function toggleRole(roleId: string) {
    setFields((current) => {
      if (!current) return current;
      if (roleId === superAdminRoleId) {
        return { ...current, roleIds: current.roleIds.includes(roleId) ? [] : [roleId] };
      }
      const others = current.roleIds.filter((id) => id !== superAdminRoleId);
      return {
        ...current,
        roleIds: others.includes(roleId)
          ? others.filter((id) => id !== roleId)
          : [...others, roleId],
      };
    });
  }

  async function save() {
    if (!fields) return;
    setSaving(true);
    setMessage(null);
    try {
      await bridge!.saveSystemUser({ id: userId, ...fields });
      if (returnHref) {
        router.push(returnHref);
        return;
      }
      await reload();
      setMessage(u.saved);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : t.system.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={embedded ? "space-y-5" : "mx-auto max-w-[900px] space-y-5"}>
      {embedded ? null : (
        <PageHeader
          eyebrow={t.system.eyebrow}
          title={user.fullName}
          description={u.editBody}
          backHref="/system/users"
          backLabel={u.backToList}
        />
      )}

      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      {message ? <FormAlert tone="success">{message}</FormAlert> : null}

      <section className="card">
        <div className="border-b border-line px-5 py-3.5 sm:px-6">
          <h2 className="text-[13.5px] font-semibold text-navy">{u.sections.identity}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={u.fields.fullName} htmlFor="fullName" required>
            <Input
              id="fullName"
              value={fields.fullName}
              maxLength={120}
              onChange={(event) => setFields({ ...fields, fullName: event.target.value })}
            />
          </Field>
          <Field label={u.fields.email} htmlFor="email" required>
            <Input
              id="email"
              type="email"
              value={fields.email}
              maxLength={160}
              onChange={(event) => setFields({ ...fields, email: event.target.value })}
            />
          </Field>
          <Field label={u.fields.phone} htmlFor="phone">
            <Input
              id="phone"
              type="tel"
              value={fields.phone}
              maxLength={40}
              onChange={(event) => setFields({ ...fields, phone: event.target.value })}
            />
          </Field>
          <Field label={u.fields.employeeNumber} htmlFor="employeeNumber">
            <Input
              id="employeeNumber"
              value={fields.employeeNumber}
              maxLength={40}
              onChange={(event) => setFields({ ...fields, employeeNumber: event.target.value })}
            />
          </Field>
          <Field label={u.fields.status} htmlFor="status">
            <Select
              id="status"
              value={fields.status}
              onChange={(event) =>
                setFields({ ...fields, status: event.target.value as LocalUser["status"] })
              }
            >
              <option value="ACTIVE">{u.statuses.ACTIVE}</option>
              <option value="INVITED">{u.statuses.INVITED}</option>
              <option value="SUSPENDED">{u.statuses.SUSPENDED}</option>
            </Select>
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="border-b border-line px-5 py-3.5 sm:px-6">
          <h2 className="text-[13.5px] font-semibold text-navy">{u.sections.access}</h2>
          <p className="mt-1 text-[12px] text-muted">{u.hints.roleProfiles}</p>
        </div>
        <div className="grid gap-2.5 p-5 sm:grid-cols-2 sm:p-6">
          {data.roles
            .filter((role) => isAssignableRole(role.key))
            .map((role) => {
            const disabled = superAdminSelected && role.id !== superAdminRoleId;
            return (
              <label
                key={role.id}
                className={`flex items-start gap-2.5 rounded-lg border border-line bg-white px-3 py-2.5 text-[13px] text-ink ${
                  disabled ? "cursor-not-allowed opacity-55" : "hover:bg-canvas/60"
                }`}
              >
                <input
                  type="checkbox"
                  checked={fields.roleIds.includes(role.id)}
                  disabled={disabled}
                  onChange={() => toggleRole(role.id)}
                  className="mt-0.5 h-4 w-4 rounded border-line"
                />
                <span>
                  <span className="block font-semibold text-navy">{roleLabel(role, locale)}</span>
                  <span className="mt-0.5 block font-mono text-[10.5px] text-muted">{role.key}</span>
                </span>
              </label>
            );
          })}
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href="/system/users" className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className={buttonClasses({ className: "sm:w-60" })}
        >
          {saving ? t.common.loading : t.common.save}
        </button>
      </div>

      <section className="card">
        <div className="border-b border-line px-5 py-3.5 sm:px-6">
          <h2 className="flex items-center gap-2 text-[13.5px] font-semibold text-navy">
            <KeyRound className="h-4 w-4 text-muted" aria-hidden />
            {u.resetTitle}
          </h2>
          <p className="mt-1 text-[12px] text-muted">{u.resetBody}</p>
        </div>
        <div className="p-5 sm:p-6">
          <p className="text-[12.5px] text-muted">{u.resetNeedsConnection}</p>
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------

export function DesktopRolesPanel({
  t,
  locale,
  fallback,
}: {
  t: Dictionary;
  locale: Locale;
  fallback: ReactNode;
}) {
  const bridge = desktopBridge();
  const { data, error, reload } = useLocalAdmin();
  const [message, setMessage] = useState<string | null>(null);
  const r = t.system.roles;

  // Before the first snapshot the mirror has no roles; the server rows are
  // accurate and must not be replaced by an empty register.
  if (!bridge || !data || data.roles.length === 0) return <>{fallback}</>;

  async function remove(role: LocalRole) {
    if (!bridge) return;
    setMessage(null);
    try {
      await bridge.deleteSystemRole({ id: role.id });
      // Re-read the mirror instead of reloading the window: offline, a reload
      // depends on a cached page and can drop the register entirely.
      await reload();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : t.system.saveFailed);
    }
  }

  return (
    <div className="mx-auto max-w-[1100px] space-y-5">
      <ReportPageHeader
        eyebrow={t.system.eyebrow}
        title={r.title}
        printTitle={r.title}
        printLabel={t.common.print}
        printFilters={[]}
        description={r.body}
        backHref="/dashboard"
        backLabel={t.system.back}
        actions={
          <Link href="/system/roles/new" className={buttonClasses()}>
            <Plus className="h-4 w-4" aria-hidden />
            {r.newRole}
          </Link>
        }
      />

      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      {message ? <FormAlert tone="error">{message}</FormAlert> : null}

      <section className="card overflow-hidden">
        {data.roles.length === 0 ? (
          <EmptyState icon={ShieldCheck} title={r.empty} body={r.emptyBody} />
        ) : (
          <Table minWidth="min-w-[860px]">
            <thead>
              <tr>
                <Th>{r.fields.name}</Th>
                <Th>{r.fields.key}</Th>
                <Th align="right">{r.users}</Th>
                <Th align="right">{r.permissions}</Th>
                <Th align="right">{t.common.actions}</Th>
              </tr>
            </thead>
            <tbody>
              {data.roles.map((role) => (
                <Tr key={role.id}>
                  <Td>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-navy">{roleLabel(role, locale)}</span>
                      <Badge tone={role.isSystem ? "navy" : "orange"}>
                        {role.isSystem ? r.system : r.custom}
                      </Badge>
                    </div>
                    {role.description ? (
                      <p className="mt-0.5 max-w-xl text-[11.5px] text-muted">{role.description}</p>
                    ) : null}
                  </Td>
                  <Td className="font-mono text-[11.5px] text-muted">{role.key}</Td>
                  <Td align="right" className="font-semibold text-navy">
                    {role.userCount}
                  </Td>
                  <Td align="right" className="font-semibold text-navy">
                    {role.permissionCount}
                  </Td>
                  <Td align="right">
                    <div className="flex items-center justify-end gap-2">
                      {!role.isSystem && role.userCount === 0 ? (
                        <button
                          type="button"
                          onClick={() => void remove(role)}
                          className={buttonClasses({ variant: "ghost", size: "sm" })}
                          aria-label={`${r.delete} ${role.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-danger" aria-hidden />
                        </button>
                      ) : null}
                      <Link
                        href={`/system/roles/${role.id}`}
                        className={buttonClasses({ variant: "secondary", size: "sm" })}
                      >
                        {t.common.edit}
                      </Link>
                    </div>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      <p className="text-[12px] text-muted">{r.deleteHint}</p>
    </div>
  );
}

export function DesktopRoleEditor({
  t,
  locale,
  roleId,
  fallback,
  mode,
  embedded = false,
  returnHref,
}: {
  t: Dictionary;
  locale: Locale;
  /** Present when editing an existing role profile. */
  roleId?: string;
  mode: "create" | "edit";
  fallback: ReactNode;
  /** Rendered inside a dialog, where the page header would repeat the title. */
  embedded?: boolean;
  /** Where to go after a successful save; set by the dialog to close it. */
  returnHref?: string;
}) {
  const router = useRouter();
  const bridge = desktopBridge();
  const { data, error, reload } = useLocalAdmin();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState<{
    key: string;
    name: string;
    nameSw: string;
    description: string;
    permissionIds: string[];
  } | null>(null);

  const role = mode === "edit" ? data?.roles.find((entry) => entry.id === roleId) ?? null : null;
  const permissionKey = role ? [...role.permissionIds].sort().join(",") : "";

  useEffect(() => {
    if (mode === "create") {
      setForm({ key: "", name: "", nameSw: "", description: "", permissionIds: [] });
      return;
    }
    if (!role) return;
    setForm({
      key: role.key,
      name: role.name,
      nameSw: role.nameSw,
      description: role.description,
      permissionIds: [...role.permissionIds].sort(),
    });
    setMessage(null);
    // Re-seed only when the stored role changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role?.id, permissionKey, mode]);

  const groups = useMemo(() => {
    const map = new Map<string, LocalPermission[]>();
    for (const permission of data?.permissions ?? []) {
      const list = map.get(permission.module) ?? [];
      list.push(permission);
      map.set(permission.module, list);
    }
    const rank = (module: string) => {
      const index = MODULE_ORDER.indexOf(module);
      return index === -1 ? MODULE_ORDER.length : index;
    };
    return [...map.entries()].sort(
      (a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]),
    );
  }, [data?.permissions]);

  // The permission catalogue arrives with the snapshot; without it the matrix
  // would look empty and could silently save an empty role.
  if (!bridge || !data || data.permissions.length === 0 || !form) return <>{fallback}</>;

  const r = t.system.roles;
  const locked = role ? role.key === SUPER_ADMIN_ROLE_KEY : false;

  async function save() {
    if (!form) return;
    setSaving(true);
    setMessage(null);
    try {
      if (mode === "create") {
        await bridge!.saveSystemRole({ ...form });
        setMessage(r.created);
        await reload();
        return;
      }
      await bridge!.saveSystemRole({ id: roleId, ...form });
      if (returnHref) {
        router.push(returnHref);
        return;
      }
      setMessage(r.saved);
      await reload();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : t.system.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!role || !roleId) return;
    setSaving(true);
    setMessage(null);
    try {
      await bridge!.deleteSystemRole({ id: roleId });
      window.location.assign("/system/roles");
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : t.system.saveFailed);
      setSaving(false);
    }
  }

  return (
    <div className={embedded ? "space-y-5" : "mx-auto max-w-[1000px] space-y-5"}>
      {embedded ? null : (
        <PageHeader
          eyebrow={t.system.eyebrow}
          title={mode === "create" ? r.createTitle : roleLabel(role!, locale)}
          description={mode === "create" ? r.createBody : role?.description || r.editBody}
          backHref="/system/roles"
          backLabel={r.backToList}
          actions={
            role ? (
              <Badge tone={role.isSystem ? "navy" : "orange"}>
                {role.isSystem ? r.system : r.custom} · {role.userCount} {r.users}
              </Badge>
            ) : undefined
          }
        />
      )}

      {error ? <FormAlert tone="error">{error}</FormAlert> : null}
      {message ? <FormAlert tone="success">{message}</FormAlert> : null}
      {locked ? <FormAlert tone="error">{r.errors.locked}</FormAlert> : null}

      <section className="card">
        <div className="border-b border-line px-5 py-3.5 sm:px-6">
          <h2 className="text-[13.5px] font-semibold text-navy">{r.fields.name}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={r.fields.key} htmlFor="key" required>
            <Input
              id="key"
              value={form.key}
              disabled={mode === "edit"}
              maxLength={40}
              onChange={(event) => setForm({ ...form, key: event.target.value })}
            />
          </Field>
          <Field label={r.fields.name} htmlFor="name" required>
            <Input
              id="name"
              value={form.name}
              disabled={locked}
              maxLength={120}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </Field>
          <Field label={r.fields.nameSw} htmlFor="nameSw" required>
            <Input
              id="nameSw"
              value={form.nameSw}
              disabled={locked}
              maxLength={120}
              onChange={(event) => setForm({ ...form, nameSw: event.target.value })}
            />
          </Field>
          <Field label={r.fields.description} htmlFor="description" className="sm:col-span-2">
            <Textarea
              id="description"
              value={form.description}
              disabled={locked}
              maxLength={400}
              rows={3}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
            />
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="border-b border-line px-5 py-3.5 sm:px-6">
          <h2 className="text-[13.5px] font-semibold text-navy">{r.permissions}</h2>
        </div>
        <div className="space-y-5 p-5 sm:p-6">
          {groups.map(([module, permissions]) => (
            <div key={module}>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">{module}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {permissions.map((permission) => (
                  <label
                    key={permission.id}
                    className="flex items-start gap-2.5 rounded-lg border border-line bg-white px-3 py-2.5 text-[12.5px]"
                  >
                    <input
                      type="checkbox"
                      checked={form.permissionIds.includes(permission.id)}
                      disabled={locked}
                      onChange={() =>
                        setForm({
                          ...form,
                          permissionIds: form.permissionIds.includes(permission.id)
                            ? form.permissionIds.filter((id) => id !== permission.id)
                            : [...form.permissionIds, permission.id],
                        })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-line"
                    />
                    <span>
                      <span className="block font-semibold text-navy">{permission.label}</span>
                      <span className="mt-0.5 block font-mono text-[10.5px] text-muted">{permission.key}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {!locked ? (
        <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
          <Link href="/system/roles" className={buttonClasses({ variant: "secondary" })}>
            {t.common.cancel}
          </Link>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className={buttonClasses({ className: "sm:w-60" })}
          >
            {saving ? t.common.loading : t.common.save}
          </button>
        </div>
      ) : null}

      {mode === "edit" && role && !role.isSystem ? (
        <section className="card">
          <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <h2 className="text-[13.5px] font-semibold text-navy">{r.delete}</h2>
              <p className="mt-1 text-[12px] text-muted">{r.deleteHint}</p>
            </div>
            <button
              type="button"
              onClick={() => void remove()}
              disabled={saving || role.userCount > 0}
              className={buttonClasses({ variant: "danger", size: "sm" })}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              {r.delete}
            </button>
          </div>
        </section>
      ) : null}

      {mode === "create" ? (
        <p className="text-[12px] text-muted">
          <UserPlus className="mr-1 inline h-3.5 w-3.5" aria-hidden />
          {r.desktopHint}
        </p>
      ) : null}
    </div>
  );
}
