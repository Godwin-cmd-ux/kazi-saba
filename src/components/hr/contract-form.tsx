"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createContractAction, renewContractAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useOfflineSaveNotice } from "./use-offline-save";
import { employeeNumber } from "@/lib/hr/format";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";

function messageOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const marker = message.lastIndexOf("Error: ");
  return marker >= 0 ? message.slice(marker + 7) : message;
}

export function ContractForm({
  t,
  mode,
  employees: initialEmployees = [],
  contractId,
  defaultStart,
  defaultEnd,
  defaultNotes,
  defaultEmployeeId,
  cancelHref,
  onSaved,
}: {
  t: Dictionary;
  mode: "create" | "renew";
  employees?: { id: string; label: string }[];
  contractId?: string;
  defaultStart: string;
  defaultEnd: string;
  defaultNotes?: string;
  defaultEmployeeId?: string;
  cancelHref: string;
  onSaved?: () => void;
}) {
  const router = useRouter();
  const confirmOfflineSave = useOfflineSaveNotice(t.management.savedOffline);
  const [state, setState] = useState<HrActionState>(initialHrState);
  const [pending, setPending] = useState(false);
  const [employees, setEmployees] = useState(initialEmployees);
  const [isDesktop, setIsDesktop] = useState(false);
  const errors = state.fieldErrors ?? {};
  const fields = t.management.fields;

  useEffect(() => {
    setIsDesktop(desktopBridge() !== null);
  }, []);

  useEffect(() => {
    if (mode !== "create") return;
    const bridge = desktopBridge();
    if (!bridge) return;
    let cancelled = false;
    void (async () => {
      try {
        const [rows, departments] = await Promise.all([
          bridge.listRecords({ resource: "Employee", limit: 5000 }),
          bridge.listRecords({ resource: "Department", limit: 500 }),
        ]);
        if (cancelled) return;
        const departmentCodes = new Map(
          departments.map((department) => [String(department.id ?? ""), String(department.code ?? "")]),
        );
        setEmployees(
          rows
            .filter((row) => row.status === "ACTIVE")
            .map((row) => {
              const id = String(row.id ?? "");
              const seq = typeof row.seq === "number" ? employeeNumber(row.seq) : null;
              const code = departmentCodes.get(String(row.departmentId ?? "")) ?? "";
              const parts = [String(row.fullName ?? ""), seq, code].filter((part): part is string => Boolean(part));
              return { id, label: parts.join(" · ") };
            })
            .filter((row) => row.id && row.label)
            .sort((a, b) => a.label.localeCompare(b.label)),
        );
      } catch {
        // Keep the server-provided employee list.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode]);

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
        await bridge.saveContract({
          employeeId: value("employeeId") || "",
          startDate: value("startDate"),
          endDate: value("endDate") || null,
          notes: value("notes") || null,
          previousContractId: mode === "renew" ? contractId ?? null : null,
        });
        if (onSaved) {
          onSaved();
          return;
        }
        if (await confirmOfflineSave()) return;
        router.push("/management/contracts");
        return;
      }
      const action = mode === "create" ? createContractAction : renewContractAction;
      const result = await action(initialHrState, formData);
      if (result.status === "error") setState(result);
    } catch (error) {
      setState({ status: "error", message: messageOf(error) });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {contractId ? <input type="hidden" name="contractId" value={contractId} /> : null}
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="border-b border-line px-5 py-4 sm:px-6">
          <h2 className="section-title">{t.management.contracts.termsSection}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          {mode === "create" ? (
            <Field
              label={t.management.contracts.employee}
              htmlFor="employeeId"
              required
              error={errors.employeeId?.[0]}
              className="sm:col-span-2"
            >
              <Select
                id="employeeId"
                name="employeeId"
                defaultValue={defaultEmployeeId}
                invalid={Boolean(errors.employeeId)}
                required
              >
                <option value="">{fields.selectOption}</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.label}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Field label={fields.startDate} htmlFor="startDate" required error={errors.startDate?.[0]}>
            <Input
              id="startDate"
              name="startDate"
              type="date"
              defaultValue={defaultStart}
              invalid={Boolean(errors.startDate)}
              required
            />
          </Field>
          <Field label={fields.endDate} htmlFor="endDate" error={errors.endDate?.[0]}>
            <Input id="endDate" name="endDate" type="date" defaultValue={defaultEnd} invalid={Boolean(errors.endDate)} />
          </Field>
          <Field label={fields.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={3} defaultValue={defaultNotes ?? ""} invalid={Boolean(errors.notes)} />
          </Field>
        </div>
      </section>

      {isDesktop ? null : (
        <section className="card">
          <div className="border-b border-line px-5 py-4 sm:px-6">
            <h2 className="section-title">{t.management.contracts.documentSection}</h2>
          </div>
          <div className="p-5 sm:p-6">
            <Field label={t.management.contracts.uploadDocument} htmlFor="document" hint={t.management.documents.fileHint}>
              <input
                id="document"
                name="document"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                className="block w-full rounded-lg border border-line bg-white px-3 py-2 text-[12.5px] text-muted file:mr-3 file:rounded-md file:border-0 file:bg-navy file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-white hover:file:bg-navy-800"
              />
            </Field>
          </div>
        </section>
      )}

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-56">
          <SubmitButton pendingLabel={t.common.loading}>
            {pending
              ? t.common.loading
              : mode === "create"
                ? t.management.contracts.new
                : t.management.contracts.renew}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
