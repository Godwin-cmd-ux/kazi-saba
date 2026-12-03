"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createCasualWorkerAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useOfflineSaveNotice } from "./use-offline-save";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

export function CasualWorkerForm({
  t,
  departments: initialDepartments,
  defaultDepartmentId,
  cancelHref,
}: {
  t: Dictionary;
  departments: { id: string; label: string }[];
  defaultDepartmentId: string;
  cancelHref: string;
}) {
  const router = useRouter();
  const confirmOfflineSave = useOfflineSaveNotice(t.management.savedOffline);
  const [state, setState] = useState<HrActionState>(initialHrState);
  const [pending, setPending] = useState(false);
  const [departments, setDepartments] = useState(initialDepartments);
  const errors = state.fieldErrors ?? {};
  const fields = t.management.fields;

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const rows = await bridge.listRecords({ resource: "Department", limit: 500 });
        if (cancelled) return;
        setDepartments(
          rows
            .map((row) => ({
              id: String(row.id ?? ""),
              label:
                typeof row.nameSw === "string" && row.nameSw && document.documentElement.lang === "sw"
                  ? row.nameSw
                  : String(row.name ?? ""),
            }))
            .filter((row) => row.id && row.label)
            .sort((a, b) => a.label.localeCompare(b.label)),
        );
      } catch {
        // Keep the server-provided departments.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const bridge = desktopBridge();
    const value = (key: string) => {
      const entry = formData.get(key);
      return typeof entry === "string" ? entry.trim() : "";
    };
    setPending(true);
    try {
      if (bridge) {
        await bridge.saveCasualWorker({
          fullName: value("fullName"),
          phone: value("phone"),
          fromField: value("fromField") || null,
          relativeContacts: value("relativeContacts") || null,
          departmentId: value("departmentId"),
          dailyRate: Number(value("dailyRate")),
          startDate: value("startDate"),
          notes: value("notes") || null,
        });
        if (await confirmOfflineSave()) return;
        router.push("/management/casual-workers");
        return;
      }
      const result = await createCasualWorkerAction(initialHrState, formData);
      if (result.status === "error") setState(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const marker = message.lastIndexOf("Error: ");
      setState({ status: "error", message: marker >= 0 ? message.slice(marker + 7) : message });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.employees.personalSection}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={fields.fullName} htmlFor="fullName" required error={errors.fullName?.[0]} className="sm:col-span-2">
            <Input id="fullName" name="fullName" invalid={Boolean(errors.fullName)} required />
          </Field>
          <Field label={fields.phone} htmlFor="phone" required error={errors.phone?.[0]}>
            <Input id="phone" name="phone" type="tel" invalid={Boolean(errors.phone)} required />
          </Field>
          <Field label={fields.from} htmlFor="fromField" hint={fields.fromHelp} error={errors.fromField?.[0]}>
            <Input id="fromField" name="fromField" invalid={Boolean(errors.fromField)} />
          </Field>
          <Field
            label={fields.relativeName}
            htmlFor="relativeContacts"
            error={errors.relativeContacts?.[0]}
            className="sm:col-span-2"
          >
            <Input id="relativeContacts" name="relativeContacts" invalid={Boolean(errors.relativeContacts)} />
          </Field>
        </div>
      </section>

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.employees.employmentSection}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={fields.department} htmlFor="departmentId" required error={errors.departmentId?.[0]}>
            <Select
              id="departmentId"
              name="departmentId"
              defaultValue={defaultDepartmentId}
              invalid={Boolean(errors.departmentId)}
              required
            >
              <option value="">{fields.selectOption}</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.management.casual.dailyRate} htmlFor="dailyRate" required error={errors.dailyRate?.[0]}>
            <Input
              id="dailyRate"
              name="dailyRate"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              invalid={Boolean(errors.dailyRate)}
              required
            />
          </Field>
          <Field label={fields.startDate} htmlFor="startDate" required error={errors.startDate?.[0]}>
            <Input id="startDate" name="startDate" type="date" invalid={Boolean(errors.startDate)} required />
          </Field>
          <Field label={fields.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={3} invalid={Boolean(errors.notes)} />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-64">
          <SubmitButton pendingLabel={t.common.loading}>
            {pending ? t.common.loading : t.management.casual.new}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
