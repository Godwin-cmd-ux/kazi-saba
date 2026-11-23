"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { Dictionary } from "@/i18n";
import type { Locale } from "@/i18n";
import { createUserAction, updateUserAction } from "@/app/(app)/system/users/actions";
import { initialAdminState, type AdminActionState } from "@/lib/system/form-state";
import { Field, Input, Select } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/alert";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

export type RoleOption = { id: string; key: string; name: string; nameSw: string };

export type UserDefaults = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  employeeNumber: string;
  status: "ACTIVE" | "INVITED" | "SUSPENDED";
  roleIds: string[];
};

export function UserForm({
  t,
  locale,
  roles,
  mode,
  defaults,
  isSelf = false,
}: {
  t: Dictionary;
  locale: Locale;
  roles: RoleOption[];
  mode: "create" | "edit";
  defaults?: UserDefaults;
  isSelf?: boolean;
}) {
  const [state, formAction] = useActionState<AdminActionState, FormData>(
    mode === "create" ? createUserAction : updateUserAction,
    initialAdminState,
  );
  const errors = state.fieldErrors ?? {};
  const u = t.system.users;

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.status === "error" && state.message ? (
        <ActionErrorToast message={state.message} />
      ) : null}
      {isSelf ? <FormAlert tone="success">{u.selfGuard}</FormAlert> : null}

      {defaults ? <input type="hidden" name="id" value={defaults.id} /> : null}

      <section className="card">
        <div className="border-b border-line px-5 py-3.5 sm:px-6">
          <h2 className="text-[13.5px] font-semibold text-navy">{u.sections.identity}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={u.fields.fullName} htmlFor="fullName" required error={errors.fullName?.[0]}>
            <Input
              id="fullName"
              name="fullName"
              defaultValue={defaults?.fullName}
              maxLength={120}
              required
              invalid={Boolean(errors.fullName)}
            />
          </Field>
          <Field label={u.fields.email} htmlFor="email" required error={errors.email?.[0]}>
            <Input
              id="email"
              name="email"
              type="email"
              defaultValue={defaults?.email}
              maxLength={160}
              required
              invalid={Boolean(errors.email)}
            />
          </Field>
          <Field label={u.fields.phone} htmlFor="phone" error={errors.phone?.[0]}>
            <Input
              id="phone"
              name="phone"
              type="tel"
              defaultValue={defaults?.phone}
              maxLength={40}
              inputMode="tel"
            />
          </Field>
          <Field
            label={u.fields.employeeNumber}
            htmlFor="employeeNumber"
            error={errors.employeeNumber?.[0]}
            hint={u.hints.employeeNumber}
          >
            <Input
              id="employeeNumber"
              name="employeeNumber"
              defaultValue={defaults?.employeeNumber}
              maxLength={40}
            />
          </Field>
          {mode === "edit" ? (
            <Field label={u.fields.status} htmlFor="status" error={errors.status?.[0]}>
              <Select id="status" name="status" defaultValue={defaults?.status ?? "ACTIVE"}>
                <option value="ACTIVE">{u.statuses.ACTIVE}</option>
                <option value="INVITED">{u.statuses.INVITED}</option>
                <option value="SUSPENDED">{u.statuses.SUSPENDED}</option>
              </Select>
            </Field>
          ) : (
            <Field
              label={u.fields.password}
              htmlFor="password"
              required
              error={errors.password?.[0] ?? errors.confirmPassword?.[0]}
              hint={u.hints.password}
            >
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                required
                invalid={Boolean(errors.password)}
              />
            </Field>
          )}
          {mode === "create" ? (
            <Field
              label={u.fields.confirmPassword}
              htmlFor="confirmPassword"
              required
              error={errors.confirmPassword?.[0]}
            >
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                required
                invalid={Boolean(errors.confirmPassword)}
              />
            </Field>
          ) : null}
        </div>
      </section>

      <section className="card">
        <div className="border-b border-line px-5 py-3.5 sm:px-6">
          <h2 className="text-[13.5px] font-semibold text-navy">{u.sections.access}</h2>
          <p className="mt-1 text-[12px] text-muted">{u.hints.roleProfiles}</p>
        </div>
        <div className="grid gap-2.5 p-5 sm:grid-cols-2 sm:p-6">
          {roles.map((role) => (
            <label
              key={role.id}
              className="flex items-start gap-2.5 rounded-lg border border-line bg-white px-3 py-2.5 text-[13px] text-ink transition-colors hover:bg-canvas/60"
            >
              <input
                type="checkbox"
                name="roleIds"
                value={role.id}
                defaultChecked={defaults?.roleIds.includes(role.id)}
                className="mt-0.5 h-4 w-4 rounded border-line"
              />
              <span>
                <span className="block font-semibold text-navy">
                  {locale === "sw" ? role.nameSw : role.name}
                </span>
                <span className="mt-0.5 block font-mono text-[10.5px] text-muted">{role.key}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link
          href={defaults ? `/system/users/${defaults.id}` : "/system/users"}
          className={buttonClasses({ variant: "secondary" })}
        >
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>
            {mode === "create" ? u.newUser : t.common.save}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
