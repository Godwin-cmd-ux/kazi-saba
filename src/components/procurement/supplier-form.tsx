"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { createSupplierAction } from "@/app/(app)/procurement/actions";
import { initialProcState, type ProcActionState } from "@/lib/procurement/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = text.lastIndexOf("Error: ");
  return marker >= 0 ? text.slice(marker + 7) : text;
}

export function SupplierForm({ t, cancelHref }: { t: Dictionary; cancelHref: string }) {
  const [state, formAction] = useActionState<ProcActionState, FormData>(
    createSupplierAction,
    initialProcState,
  );
  const errors = state.fieldErrors ?? {};
  const f = t.procurement.suppliers.fields;
  const router = useRouter();
  const { toast } = useToast();
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);

  return (
    <form
      action={formAction}
      className="space-y-5"
      noValidate
      onSubmit={(event) => {
        const bridge = desktopBridge();
        if (!bridge) return;
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const value = (key: string) => {
          const entry = data.get(key);
          return typeof entry === "string" ? entry : "";
        };
        void (async () => {
          try {
            await bridge.saveSupplier({
              name: value("name"),
              contactName: value("contactName"),
              phone: value("phone"),
              email: value("email"),
              tin: value("tin"),
              address: value("address"),
              category: value("category"),
              notes: value("notes"),
              isActive: data.get("isActive") !== null,
            });
            // Offline the supplier register cannot be fetched, so confirm the
            // local save in place; the outbox uploads it when the connection returns.
            if (await desktopIsOffline()) {
              toast("success", t.procurement.savedOffline);
              return;
            }
            router.push("/procurement/suppliers?created=1");
          } catch (error) {
            setOfflineMessage(errorMessage(error));
          }
        })();
      }}
    >
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {offlineMessage ? <ActionErrorToast message={offlineMessage} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={f.name} htmlFor="name" required error={errors.name?.[0]} className="sm:col-span-2">
            <Input id="name" name="name" maxLength={160} required invalid={Boolean(errors.name)} />
          </Field>
          <Field label={f.contactName} htmlFor="contactName" error={errors.contactName?.[0]}>
            <Input id="contactName" name="contactName" maxLength={120} />
          </Field>
          <Field label={f.phone} htmlFor="phone" error={errors.phone?.[0]}>
            <Input id="phone" name="phone" maxLength={40} inputMode="tel" />
          </Field>
          <Field label={f.email} htmlFor="email" error={errors.email?.[0]}>
            <Input id="email" name="email" type="email" maxLength={160} invalid={Boolean(errors.email)} />
          </Field>
          <Field label={f.tin} htmlFor="tin" error={errors.tin?.[0]}>
            <Input id="tin" name="tin" maxLength={40} />
          </Field>
          <Field label={f.category} htmlFor="category" error={errors.category?.[0]}>
            <Input id="category" name="category" maxLength={80} />
          </Field>
          <Field label={f.address} htmlFor="address" error={errors.address?.[0]}>
            <Input id="address" name="address" maxLength={300} />
          </Field>
          <Field label={f.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={2} />
          </Field>
          <label className="flex items-center gap-2 text-[13px] font-medium text-ink sm:col-span-2">
            <input type="checkbox" name="isActive" defaultChecked className="h-4 w-4 rounded border-line" />
            {t.procurement.suppliers.statuses.ACTIVE}
          </label>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-60">
          <SubmitButton pendingLabel={t.common.loading}>{t.procurement.suppliers.new}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
