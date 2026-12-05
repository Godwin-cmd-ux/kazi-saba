"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createMachineAction } from "@/app/(app)/engineering/actions";
import { initialEngState, type EngActionState } from "@/lib/engineering/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";

const CATEGORIES = ["ELUTION_PLANT", "CRUSHER", "MILL", "CONCENTRATOR", "GENERATOR", "VEHICLE", "OTHER"] as const;
const STATUSES = ["OPERATIONAL", "UNDER_MAINTENANCE", "OUT_OF_SERVICE", "RETIRED"] as const;

export function MachineForm({ t, cancelHref }: { t: Dictionary; cancelHref: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [state, setState] = useState<EngActionState>(initialEngState);
  const [pending, setPending] = useState(false);
  const errors = state.fieldErrors ?? {};

  function formInput(form: FormData): Record<string, unknown> {
    function value(key: string): string {
      const entry = form.get(key);
      return typeof entry === "string" ? entry.trim() : "";
    }
    const optional = (key: string) => (value(key) ? value(key) : null);
    return {
      code: value("code").toUpperCase(),
      name: value("name"),
      category: value("category") || "OTHER",
      status: value("status") || "OPERATIONAL",
      location: optional("location"),
      commissionedAt: optional("commissionedAt"),
      notes: optional("notes"),
    };
  }

  function errorMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    const marker = message.lastIndexOf("Error: ");
    return marker >= 0 ? message.slice(marker + 7) : message;
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const bridge = desktopBridge();
    if (bridge) {
      setPending(true);
      try {
        await bridge.saveMachine(formInput(formData));
        // Offline the register page cannot be fetched, so confirm the local
        // save in place; the outbox uploads it when the connection returns.
        if (await desktopIsOffline()) {
          toast("success", t.engineering.machines.savedOffline);
          form.reset();
          setState(initialEngState);
          return;
        }
        router.push("/engineering/machinery");
      } catch (error) {
        setState({ status: "error", message: errorMessage(error) });
      } finally {
        setPending(false);
      }
      return;
    }
    setPending(true);
    try {
      const result = await createMachineAction(initialEngState, formData);
      if (result.status === "error") setState(result);
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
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
