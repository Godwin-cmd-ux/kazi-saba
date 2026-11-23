"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createWorkOrderAction } from "@/app/(app)/engineering/actions";
import { initialEngState, type EngActionState } from "@/lib/engineering/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Select, Textarea, Input } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;

export function WorkOrderForm({
  t,
  machines,
  defaultMachineId,
  cancelHref,
}: {
  t: Dictionary;
  machines: { id: string; label: string }[];
  defaultMachineId?: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<EngActionState, FormData>(createWorkOrderAction, initialEngState);
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={t.engineering.maintenance.machine} htmlFor="machineId" required error={errors.machineId?.[0]}>
            <Select
              id="machineId"
              name="machineId"
              defaultValue={defaultMachineId ?? ""}
              invalid={Boolean(errors.machineId)}
              required
            >
              <option value="">{t.management.fields.selectOption}</option>
              {machines.map((machine) => (
                <option key={machine.id} value={machine.id}>
                  {machine.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.engineering.maintenance.priority} htmlFor="priority" required error={errors.priority?.[0]}>
            <Select id="priority" name="priority" defaultValue="MEDIUM" required>
              {PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {t.engineering.maintenance.priorities[priority]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t.engineering.maintenance.titleField}
            htmlFor="title"
            required
            error={errors.title?.[0]}
            className="sm:col-span-2"
          >
            <Input id="title" name="title" invalid={Boolean(errors.title)} required />
          </Field>
          <Field
            label={t.engineering.maintenance.description}
            htmlFor="description"
            required
            error={errors.description?.[0]}
            className="sm:col-span-2"
          >
            <Textarea id="description" name="description" rows={4} invalid={Boolean(errors.description)} required />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-56">
          <SubmitButton pendingLabel={t.common.loading}>{t.engineering.maintenance.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
