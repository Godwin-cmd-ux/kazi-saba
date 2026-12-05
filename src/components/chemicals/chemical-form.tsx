"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { createChemicalAction } from "@/app/(app)/chemicals/actions";
import { initialChemState, type ChemActionState } from "@/lib/chemicals/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";

const UNITS = ["KG", "G", "L", "ML", "UNIT"] as const;

export function ChemicalForm({
  t,
  locations,
  cancelHref,
}: {
  t: Dictionary;
  locations: { id: string; label: string }[];
  cancelHref: string;
}) {
  const [state, formAction] = useActionState<ChemActionState, FormData>(
    createChemicalAction,
    initialChemState,
  );
  const router = useRouter();
  const { toast } = useToast();
  const [offlineState, setOfflineState] = useState<ChemActionState>(initialChemState);
  const [pending, setPending] = useState(false);
  const errors = offlineState.fieldErrors ?? state.fieldErrors ?? {};
  const message =
    offlineState.status === "error" ? offlineState.message : state.status === "error" ? state.message : undefined;

  function formInput(form: FormData): Record<string, unknown> {
    function value(key: string): string {
      const entry = form.get(key);
      return typeof entry === "string" ? entry.trim() : "";
    }
    const optional = (key: string) => (value(key) ? value(key) : null);
    const reorder = value("reorderLevel");
    return {
      code: value("code").toUpperCase(),
      name: value("name"),
      casNumber: optional("casNumber"),
      hazardClass: optional("hazardClass"),
      baseUnit: value("baseUnit") || "KG",
      reorderLevel: reorder ? Number(reorder) : null,
      gclaRegistration: optional("gclaRegistration"),
      gclaPermitExpiry: optional("gclaPermitExpiry"),
      sdsVersion: optional("sdsVersion"),
      defaultLocationId: optional("defaultLocationId"),
      notes: optional("notes"),
    };
  }

  function errorMessage(error: unknown): string {
    const text = error instanceof Error ? error.message : String(error);
    const marker = text.lastIndexOf("Error: ");
    return marker >= 0 ? text.slice(marker + 7) : text;
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    const bridge = desktopBridge();
    if (!bridge) return;
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    setPending(true);
    try {
      await bridge.saveChemical(formInput(formData));
      // Offline the register page cannot be fetched, so confirm the local save
      // in place; the outbox uploads it when the connection returns.
      if (await desktopIsOffline()) {
        toast("success", t.chemicals.savedOffline);
        form.reset();
        setOfflineState(initialChemState);
        return;
      }
      router.push("/chemicals/register");
    } catch (error) {
      setOfflineState({ status: "error", message: errorMessage(error) });
    } finally {
      setPending(false);
    }
  }

  return (
    <form action={formAction} onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      {message ? <ActionErrorToast message={message} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={t.chemicals.register.code} htmlFor="code" required hint={t.chemicals.validation.code} error={errors.code?.[0]}>
            <Input id="code" name="code" className="font-mono uppercase" invalid={Boolean(errors.code)} required />
          </Field>
          <Field label={t.chemicals.register.name} htmlFor="name" required error={errors.name?.[0]}>
            <Input id="name" name="name" invalid={Boolean(errors.name)} required />
          </Field>
          <Field label={t.chemicals.register.cas} htmlFor="casNumber" error={errors.casNumber?.[0]}>
            <Input id="casNumber" name="casNumber" className="font-mono" invalid={Boolean(errors.casNumber)} />
          </Field>
          <Field label={t.chemicals.register.hazard} htmlFor="hazardClass" error={errors.hazardClass?.[0]}>
            <Input id="hazardClass" name="hazardClass" invalid={Boolean(errors.hazardClass)} />
          </Field>
          <Field label={t.chemicals.register.unit} htmlFor="baseUnit" required error={errors.baseUnit?.[0]}>
            <Select id="baseUnit" name="baseUnit" defaultValue="KG" invalid={Boolean(errors.baseUnit)} required>
              {UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {t.chemicals.units[unit]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.chemicals.register.reorder} htmlFor="reorderLevel" error={errors.reorderLevel?.[0]}>
            <Input
              id="reorderLevel"
              name="reorderLevel"
              type="number"
              step="0.001"
              min="0"
              inputMode="decimal"
              invalid={Boolean(errors.reorderLevel)}
            />
          </Field>
          <Field label={t.chemicals.register.gcla} htmlFor="gclaRegistration" error={errors.gclaRegistration?.[0]}>
            <Input id="gclaRegistration" name="gclaRegistration" invalid={Boolean(errors.gclaRegistration)} />
          </Field>
          <Field label={t.chemicals.register.gclaExpiry} htmlFor="gclaPermitExpiry" error={errors.gclaPermitExpiry?.[0]}>
            <Input
              id="gclaPermitExpiry"
              name="gclaPermitExpiry"
              type="date"
              invalid={Boolean(errors.gclaPermitExpiry)}
            />
          </Field>
          <Field label={t.chemicals.register.sds} htmlFor="sdsVersion" error={errors.sdsVersion?.[0]}>
            <Input id="sdsVersion" name="sdsVersion" invalid={Boolean(errors.sdsVersion)} />
          </Field>
          <Field label={t.chemicals.register.defaultLocation} htmlFor="defaultLocationId" error={errors.defaultLocationId?.[0]}>
            <Select id="defaultLocationId" name="defaultLocationId" invalid={Boolean(errors.defaultLocationId)}>
              <option value="">—</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.chemicals.register.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={3} invalid={Boolean(errors.notes)} />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-56">
          <SubmitButton pendingLabel={t.common.loading}>{t.chemicals.register.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
