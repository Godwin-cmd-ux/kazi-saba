"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { Dictionary } from "@/i18n";
import { createRoleAction, updateRoleAction } from "@/app/(app)/system/roles/actions";
import { initialAdminState, type AdminActionState } from "@/lib/system/form-state";
import type { PermissionGroup } from "@/lib/system/roles";
import { Field, Input, Textarea } from "@/components/ui/field";
import { FormAlert } from "@/components/ui/alert";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { Badge } from "@/components/ui/badge";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

export type RoleDefaults = {
  id: string;
  key: string;
  name: string;
  nameSw: string;
  description: string;
  permissionIds: string[];
};

export function RoleForm({
  t,
  mode,
  groups,
  defaults,
  locked = false,
  modal = false,
}: {
  t: Dictionary;
  mode: "create" | "edit";
  groups: PermissionGroup[];
  defaults?: RoleDefaults;
  locked?: boolean;
  /** The form is in a dialog, so saving returns to the register and closes it. */
  modal?: boolean;
}) {
  const [state, formAction] = useActionState<AdminActionState, FormData>(
    mode === "create" ? createRoleAction : updateRoleAction,
    initialAdminState,
  );
  const [selected, setSelected] = useState(defaults?.permissionIds.length ?? 0);
  const errors = state.fieldErrors ?? {};
  const r = t.system.roles;

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.status === "error" && state.message ? (
        <ActionErrorToast message={state.message} />
      ) : null}
      {locked ? <FormAlert tone="success">{r.hints.locked}</FormAlert> : null}
      {defaults ? <input type="hidden" name="id" value={defaults.id} /> : null}
      {modal ? <input type="hidden" name="modal" value="1" /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field
            label={r.fields.key}
            htmlFor="key"
            required={mode === "create"}
            error={errors.key?.[0]}
            hint={mode === "create" ? r.hints.key : undefined}
          >
            <Input
              id="key"
              name="key"
              defaultValue={defaults?.key}
              disabled={mode === "edit"}
              maxLength={40}
              required={mode === "create"}
              pattern="[a-z][a-z0-9_]{2,39}"
              invalid={Boolean(errors.key)}
              className="font-mono"
            />
          </Field>
          <div className="hidden sm:block" />
          <Field label={r.fields.name} htmlFor="name" required error={errors.name?.[0]}>
            <Input
              id="name"
              name="name"
              defaultValue={defaults?.name}
              maxLength={120}
              required
              invalid={Boolean(errors.name)}
            />
          </Field>
          <Field label={r.fields.nameSw} htmlFor="nameSw" required error={errors.nameSw?.[0]}>
            <Input
              id="nameSw"
              name="nameSw"
              defaultValue={defaults?.nameSw}
              maxLength={120}
              required
              invalid={Boolean(errors.nameSw)}
            />
          </Field>
          <Field
            label={r.fields.description}
            htmlFor="description"
            error={errors.description?.[0]}
            className="sm:col-span-2"
          >
            <Textarea
              id="description"
              name="description"
              defaultValue={defaults?.description}
              rows={2}
              maxLength={400}
            />
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5 sm:px-6">
          <div>
            <h2 className="text-[13.5px] font-semibold text-navy">{r.matrixTitle}</h2>
            <p className="mt-1 text-[12px] text-muted">{r.matrixBody}</p>
          </div>
          <Badge tone="navy">
            {selected} {r.selected}
          </Badge>
        </div>
        <div className="space-y-5 p-5 sm:p-6">
          {groups.map((group) => {
            const label = r.modules[group.module as keyof typeof r.modules] ?? group.module;
            return (
              <fieldset key={group.module} disabled={locked}>
                <legend className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                  {label}
                </legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {group.items.map((permission) => (
                    <label
                      key={permission.id}
                      className="flex items-start gap-2.5 rounded-lg border border-line bg-white px-3 py-2 text-[12.5px] text-ink transition-colors hover:bg-canvas/60"
                    >
                      <input
                        type="checkbox"
                        name="permissions"
                        value={permission.id}
                        defaultChecked={defaults?.permissionIds.includes(permission.id)}
                        onChange={(event) =>
                          setSelected((count) => count + (event.target.checked ? 1 : -1))
                        }
                        disabled={locked}
                        className="mt-0.5 h-4 w-4 rounded border-line"
                      />
                      <span className="leading-5">{permission.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          })}
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link
          href="/system/roles"
          className={buttonClasses({ variant: "secondary" })}
        >
          {t.common.cancel}
        </Link>
        {locked ? null : (
          <div className="sm:w-60">
            <SubmitButton pendingLabel={t.common.loading}>
              {mode === "create" ? r.newRole : t.common.save}
            </SubmitButton>
          </div>
        )}
      </div>
    </form>
  );
}
