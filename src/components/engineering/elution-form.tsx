"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createElutionJobAction } from "@/app/(app)/engineering/actions";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";
import { useEngineeringAction } from "./use-engineering-action";

export function ElutionForm({
  t,
  machines,
  employees,
  defaultMachineId,
  defaultStartedAt,
  defaultEndedAt,
  cancelHref,
}: {
  t: Dictionary;
  machines: { id: string; label: string }[];
  employees: { id: string; label: string }[];
  defaultMachineId?: string;
  defaultStartedAt: string;
  defaultEndedAt: string;
  cancelHref: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { state, pending, submit } = useEngineeringAction(createElutionJobAction);
  const errors = state.fieldErrors ?? {};
  const [startedAt, setStartedAt] = useState(defaultStartedAt);
  const [endedAt, setEndedAt] = useState(defaultEndedAt);
  const elapsed = startedAt && endedAt
    ? (new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 3_600_000
    : 0;
  const totalHours = elapsed > 0 ? elapsed.toFixed(2) : "—";

  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          function value(key: string): string {
            const entry = form.get(key);
            return typeof entry === "string" ? entry.trim() : "";
          }
          await desktopBridge()!.saveElutionJob({
            startedAt: value("startedAt"),
            endedAt: value("endedAt"),
            machineId: value("machineId"),
            responsibleEmployeeId: value("responsibleEmployeeId"),
            customerName: value("customerName"),
            customerContact: value("customerContact") || null,
            estimatedProduct: Number(value("estimatedProduct")),
            notes: value("notes") || null,
          });
          // Offline the register page cannot be fetched, so confirm the local
          // save in place; the outbox uploads it when the connection returns.
          if (await desktopIsOffline()) {
            toast("success", t.engineering.elution.savedOffline);
            return;
          }
          // The new job exists only in the local profile until it synchronizes,
          // so return to the register, which renders the local rows.
          router.push("/engineering/elution?saved=created");
        })
      }
      className="space-y-5"
      noValidate
    >
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={t.engineering.elution.startedAt} htmlFor="startedAt" required error={errors.startedAt?.[0]}>
            <Input id="startedAt" name="startedAt" type="datetime-local" value={startedAt} onChange={(event) => setStartedAt(event.target.value)} invalid={Boolean(errors.startedAt)} required />
          </Field>
          <Field label={t.engineering.elution.endedAt} htmlFor="endedAt" required error={errors.endedAt?.[0]}>
            <Input id="endedAt" name="endedAt" type="datetime-local" value={endedAt} onChange={(event) => setEndedAt(event.target.value)} invalid={Boolean(errors.endedAt)} required />
          </Field>
          <Field label={t.engineering.elution.totalHours} htmlFor="totalHours">
            <Input id="totalHours" type="text" value={totalHours === "—" ? "—" : `${totalHours} h`} readOnly aria-readonly="true" className="bg-canvas text-muted" />
          </Field>
          <Field label={t.engineering.elution.responsible} htmlFor="responsibleEmployeeId" required error={errors.responsibleEmployeeId?.[0]}>
            <Select id="responsibleEmployeeId" name="responsibleEmployeeId" defaultValue="" invalid={Boolean(errors.responsibleEmployeeId)} required>
              <option value="">{t.management.fields.selectOption}</option>
              {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.label}</option>)}
            </Select>
          </Field>
          <Field label={t.engineering.elution.customer} htmlFor="customerName" required error={errors.customerName?.[0]}>
            <Input id="customerName" name="customerName" invalid={Boolean(errors.customerName)} required />
          </Field>
          <Field label={t.engineering.elution.contact} htmlFor="customerContact" error={errors.customerContact?.[0]}>
            <Input id="customerContact" name="customerContact" invalid={Boolean(errors.customerContact)} />
          </Field>
          <Field label={t.engineering.elution.machine} htmlFor="machineId" required error={errors.machineId?.[0]}>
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
          <Field
            label={t.engineering.elution.estimated}
            htmlFor="estimatedProduct"
            required
            hint={t.engineering.elution.estimatedHint}
            error={errors.estimatedProduct?.[0]}
          >
            <Input
              id="estimatedProduct"
              name="estimatedProduct"
              type="number"
              step="0.001"
              min="0"
              inputMode="decimal"
              invalid={Boolean(errors.estimatedProduct)}
              required
            />
          </Field>
          <Field label={t.engineering.elution.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={3} invalid={Boolean(errors.notes)} />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-56">
          <SubmitButton pendingLabel={t.common.loading}>{t.engineering.recordElution}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
