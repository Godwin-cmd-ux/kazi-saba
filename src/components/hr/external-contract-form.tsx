"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import {
  createExternalContractAction,
  updateExternalContractAction,
} from "@/app/(app)/management/external-contracts/actions";
import type { Dictionary } from "@/i18n";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import { toDateInput } from "@/lib/hr/format";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useOfflineSaveNotice } from "./use-offline-save";

export type ExternalContractFormValues = {
  id?: string;
  title?: string;
  reference?: string;
  externalParty?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  category?: string;
  contractType?: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  valueTzs?: string;
  terms?: string;
};

function messageOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const marker = message.lastIndexOf("Error: ");
  return marker >= 0 ? message.slice(marker + 7) : message;
}

export function ExternalContractForm({
  t,
  mode,
  values,
  cancelHref,
  onCancel,
}: {
  t: Dictionary;
  mode: "create" | "edit";
  values?: ExternalContractFormValues;
  cancelHref: string;
  /** When the form is inside a dialog, cancel closes it instead of navigating. */
  onCancel?: () => void;
}) {
  const router = useRouter();
  const confirmOfflineSave = useOfflineSaveNotice(t.management.savedOffline);
  const action = mode === "create" ? createExternalContractAction : updateExternalContractAction;
  const [state, formAction] = useActionState<HrActionState, FormData>(action, initialHrState);
  const [localState, setLocalState] = useState<HrActionState>(initialHrState);
  const [pending, setPending] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const errors = state.fieldErrors ?? localState.fieldErrors ?? {};
  const x = t.management.externalContracts;

  useEffect(() => {
    setIsDesktop(desktopBridge() !== null);
  }, []);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    const bridge = desktopBridge();
    if (!bridge) return;
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const value = (key: string) => {
      const entry = formData.get(key);
      return typeof entry === "string" ? entry.trim() : "";
    };
    setPending(true);
    setLocalState(initialHrState);
    try {
      const valueTzs = value("valueTzs");
      await bridge.saveExternalContract({
        ...(mode === "edit" && values?.id ? { id: values.id } : {}),
        title: value("title"),
        reference: value("reference"),
        externalParty: value("externalParty"),
        contactName: value("contactName") || null,
        contactPhone: value("contactPhone") || null,
        contactEmail: value("contactEmail") || null,
        category: value("category"),
        contractType: value("contractType") || null,
        description: value("description") || null,
        startDate: value("startDate"),
        endDate: value("endDate") || null,
        valueTzs: valueTzs ? Number(valueTzs) : null,
        terms: value("terms") || null,
      });
      if (await confirmOfflineSave()) {
        onCancel?.();
        return;
      }
      onCancel?.();
      router.push(cancelHref);
    } catch (error) {
      setLocalState({ status: "error", message: messageOf(error) });
    } finally {
      setPending(false);
    }
  }

  return (
    <form action={formAction} onSubmit={onSubmit} className="space-y-5" noValidate>
      {values?.id ? <input type="hidden" name="id" value={values.id} /> : null}
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {localState.status === "error" && localState.message ? (
        <ActionErrorToast message={localState.message} />
      ) : null}
      <section className="card p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={x.title} htmlFor="title" required error={errors.title?.[0]}>
            <Input id="title" name="title" defaultValue={values?.title} required invalid={Boolean(errors.title)} />
          </Field>
          <Field label={x.reference} htmlFor="reference" required error={errors.reference?.[0]}>
            <Input id="reference" name="reference" defaultValue={values?.reference} required invalid={Boolean(errors.reference)} />
          </Field>
          <Field label={x.externalParty} htmlFor="externalParty" required error={errors.externalParty?.[0]}>
            <Input id="externalParty" name="externalParty" defaultValue={values?.externalParty} required invalid={Boolean(errors.externalParty)} />
          </Field>
          <Field label={x.category} htmlFor="category" required error={errors.category?.[0]}>
            <Select id="category" name="category" defaultValue={values?.category ?? "SUPPLIER"} required>
              {Object.entries(x.categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
          </Field>
          <Field label={x.contractType} htmlFor="contractType" error={errors.contractType?.[0]}>
            <Input id="contractType" name="contractType" defaultValue={values?.contractType} />
          </Field>
          <Field label={x.value} htmlFor="valueTzs" hint={x.valueHint} error={errors.valueTzs?.[0]}>
            <Input id="valueTzs" name="valueTzs" type="number" min="0" step="0.01" inputMode="decimal" defaultValue={values?.valueTzs} />
          </Field>
          <Field label={x.contactName} htmlFor="contactName" error={errors.contactName?.[0]}>
            <Input id="contactName" name="contactName" defaultValue={values?.contactName} />
          </Field>
          <Field label={x.contactPhone} htmlFor="contactPhone" error={errors.contactPhone?.[0]}>
            <Input id="contactPhone" name="contactPhone" defaultValue={values?.contactPhone} />
          </Field>
          <Field label={x.contactEmail} htmlFor="contactEmail" error={errors.contactEmail?.[0]}>
            <Input id="contactEmail" name="contactEmail" type="email" defaultValue={values?.contactEmail} />
          </Field>
          <Field label={x.start} htmlFor="startDate" required error={errors.startDate?.[0]}>
            <Input id="startDate" name="startDate" type="date" defaultValue={values?.startDate ?? toDateInput(new Date())} required />
          </Field>
          <Field label={x.end} htmlFor="endDate" error={errors.endDate?.[0]}>
            <Input id="endDate" name="endDate" type="date" defaultValue={values?.endDate} />
          </Field>
          <Field label={x.description} htmlFor="description" error={errors.description?.[0]} className="sm:col-span-2">
            <Textarea id="description" name="description" rows={3} defaultValue={values?.description} />
          </Field>
          <Field label={x.terms} htmlFor="terms" error={errors.terms?.[0]} className="sm:col-span-2">
            <Textarea id="terms" name="terms" rows={5} defaultValue={values?.terms} />
          </Field>
          {isDesktop ? null : (
            <Field label={x.document} htmlFor="document" hint={t.management.documents.fileHint} error={errors.document?.[0]} className="sm:col-span-2">
              <input id="document" name="document" type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" className="block w-full rounded-lg border border-line bg-white px-3 py-2 text-[12.5px] text-muted file:mr-3 file:rounded-md file:border-0 file:bg-navy file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-white" />
            </Field>
          )}
        </div>
      </section>
      <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row">
        {onCancel ? (
          <button type="button" onClick={onCancel} className={buttonClasses({ variant: "secondary" })}>
            {t.common.cancel}
          </button>
        ) : (
          <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>{t.common.cancel}</Link>
        )}
        <div className="sm:w-56"><SubmitButton pendingLabel={t.common.loading} variant="navy">{pending ? t.common.loading : mode === "create" ? x.create : t.common.save}</SubmitButton></div>
      </div>
    </form>
  );
}
