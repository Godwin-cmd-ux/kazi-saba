"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createMachineAction } from "@/app/(app)/engineering/actions";
import { initialEngState, type EngActionState } from "@/lib/engineering/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

const CATEGORIES = ["ELUTION_PLANT", "CRUSHER", "MILL", "CONCENTRATOR", "GENERATOR", "VEHICLE", "OTHER"] as const;
const STATUSES = ["OPERATIONAL", "UNDER_MAINTENANCE", "OUT_OF_SERVICE", "RETIRED"] as const;

export function MachineForm({ t, cancelHref }: { t: Dictionary; cancelHref: string }) {
  const [state, formAction] = useActionState<EngActionState, FormData>(createMachineAction, initialEngState);
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={t.engineering.machines.code} htmlFor="code" required error={errors.code?.[0]}>
            <Input
              id="code"
              name="code"
              placeholder="KS-MCH-0001"
              autoComplete="off"
              invalid={Boolean(errors.code)}
              required
            />
          </Field>
          <Field label={t.engineering.machines.name} htmlFor="name" required error={errors.name?.[0]}>
            <Input id="name" name="name" invalid={Boolean(errors.name)} required />
          </Field>
          <Field label={t.engineering.machines.category} htmlFor="category" required error={errors.category?.[0]}>
            <Select id="category" name="category" defaultValue="OTHER" required>
              {CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {t.engineering.machines.categories[category]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.engineering.machines.status} htmlFor="status" required error={errors.status?.[0]}>
            <Select id="status" name="status" defaultValue="OPERATIONAL" required>
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {t.engineering.machines.statuses[status]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.engineering.machines.location} htmlFor="location" error={errors.location?.[0]}>
            <Input id="location" name="location" invalid={Boolean(errors.location)} />
          </Field>
          <Field label={t.engineering.machines.commissionedAt} htmlFor="commissionedAt" error={errors.commissionedAt?.[0]}>
            <Input
              id="commissionedAt"
              name="commissionedAt"
              type="date"
              invalid={Boolean(errors.commissionedAt)}
            />
          </Field>
          <Field label={t.engineering.machines.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={3} invalid={Boolean(errors.notes)} />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-56">
          <SubmitButton pendingLabel={t.common.loading}>{t.engineering.addMachine}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
