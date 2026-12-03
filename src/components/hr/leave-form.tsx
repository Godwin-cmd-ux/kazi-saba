"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { createLeaveRequestAction } from "@/app/(app)/management/actions";
import { initialHrState, type HrActionState } from "@/lib/hr/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { desktopBridge } from "@/lib/desktop/bridge";
import { useOfflineSaveNotice } from "./use-offline-save";

function messageOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const marker = message.lastIndexOf("Error: ");
  return marker >= 0 ? message.slice(marker + 7) : message;
}

const LEAVE_TYPES = ["ANNUAL", "SICK", "MATERNITY", "PATERNITY", "COMPASSIONATE", "UNPAID"] as const;

type EmployeeSearchResult = {
  id: string;
  seq: number;
  fullName: string;
  phone: string;
  email: string | null;
  department: { name: string; nameSw: string };
};

function employeeLabel(employee: EmployeeSearchResult) {
  return `${employee.fullName} · KS-EMP-${String(employee.seq).padStart(4, "0")} · ${employee.department.name}`;
}

function EmployeeCombobox({ t, error }: { t: Dictionary; error?: string }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<EmployeeSearchResult[]>([]);
  const [selected, setSelected] = useState<EmployeeSearchResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    requestRef.current?.abort();
    requestRef.current = controller;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setFailed(false);
      try {
        const response = await fetch(`/api/workflows/leave/employees?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!response.ok) throw new Error("Employee search failed");
        const data = await response.json() as { employees: EmployeeSearchResult[] };
        setResults(data.employees);
      } catch (cause) {
        if (!(cause instanceof DOMException && cause.name === "AbortError")) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return (
    <div className="relative">
      <input type="hidden" name="employeeId" value={selected?.id ?? ""} />
      {selected ? (
        <div className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-white px-3 text-sm text-navy">
          <span className="min-w-0 flex-1 truncate">{employeeLabel(selected)}</span>
          <button
            type="button"
            className="rounded px-2 py-1 text-xs text-muted hover:bg-canvas"
            onClick={() => { setSelected(null); setQuery(""); setOpen(true); }}
            aria-label={t.common.clear}
          >
            {t.common.clear}
          </button>
        </div>
      ) : (
        <input
          id="employee-search"
          type="search"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}
          placeholder={t.management.leave.employeeSearch}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-invalid={Boolean(error)}
          className="h-11 w-full rounded-lg border border-line bg-white px-3 text-sm text-navy outline-none focus:border-gold focus:ring-2 focus:ring-gold/15"
        />
      )}
      {open && !selected ? (
        <div className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-line bg-white py-1 shadow-lg">
          {loading ? <p className="px-3 py-3 text-xs text-muted">{t.common.loading}</p> : null}
          {!loading && failed ? <p className="px-3 py-3 text-xs text-red-700">{t.management.errors.generic}</p> : null}
          {!loading && !failed && results.length === 0 ? (
            <p className="px-3 py-3 text-xs text-muted">{t.management.leave.noEmployees}</p>
          ) : null}
          {!loading && !failed ? (
            <ul id={listId} role="listbox">
              {results.map((employee) => (
                <li key={employee.id} role="option" aria-selected="false">
                  <button
                    type="button"
                    className="block w-full px-3 py-2 text-left hover:bg-canvas"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => { setSelected(employee); setOpen(false); }}
                  >
                    <span className="block truncate text-sm font-medium text-navy">{employee.fullName}</span>
                    <span className="block truncate text-[11px] text-muted">
                      KS-EMP-{String(employee.seq).padStart(4, "0")} · {employee.department.name}
                      {employee.phone ? ` · ${employee.phone}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function LeaveRequestForm({
  t,
  employees,
  mode = "self",
  defaultEmployeeId,
  cancelHref,
}: {
  t: Dictionary;
  employees?: { id: string; label: string }[];
  mode?: "self" | "management" | "department";
  defaultEmployeeId?: string;
  cancelHref: string;
}) {
  const router = useRouter();
  const confirmOfflineSave = useOfflineSaveNotice(t.management.savedOffline);
  const [state, formAction] = useActionState<HrActionState, FormData>(
    createLeaveRequestAction,
    initialHrState,
  );
  const [localState, setLocalState] = useState<HrActionState>(initialHrState);
  const [saving, setSaving] = useState(false);
  const errors = state.fieldErrors ?? localState.fieldErrors ?? {};

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    const bridge = desktopBridge();
    // Department representatives search the server's employee directory, so
    // that flow stays online-only.
    if (!bridge || mode === "department") return;
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const value = (key: string) => {
      const entry = formData.get(key);
      return typeof entry === "string" ? entry.trim() : "";
    };
    setSaving(true);
    setLocalState(initialHrState);
    try {
      await bridge.saveLeaveRequest({
        mode: mode === "self" ? "self" : "management",
        employeeId: value("employeeId"),
        type: value("type"),
        startDate: value("startDate"),
        endDate: value("endDate"),
        reason: value("reason") || null,
      });
      if (await confirmOfflineSave()) return;
      const base = window.location.pathname.startsWith("/workflows")
        ? "/workflows/leave"
        : "/management/leave";
      router.push(`${base}?saved=requested`);
    } catch (error) {
      setLocalState({ status: "error", message: messageOf(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form action={formAction} onSubmit={onSubmit} className="space-y-5" noValidate>
      <input type="hidden" name="mode" value={mode} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {localState.status === "error" && localState.message ? (
        <ActionErrorToast message={localState.message} />
      ) : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          {mode === "department" ? (
            <Field
              label={t.management.leave.employee}
              htmlFor="employee-search"
              required
              error={errors.employeeId?.[0]}
              className="sm:col-span-2"
            >
              <EmployeeCombobox t={t} error={errors.employeeId?.[0]} />
            </Field>
          ) : employees ? (
            <Field
              label={t.management.leave.employee}
              htmlFor="employeeId"
              required
              error={errors.employeeId?.[0]}
              className="sm:col-span-2"
            >
              <Select id="employeeId" name="employeeId" defaultValue={defaultEmployeeId} invalid={Boolean(errors.employeeId)} required>
                <option value="">{t.management.fields.selectOption}</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.label}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <input type="hidden" name="employeeId" value={defaultEmployeeId ?? ""} />
          )}
          <Field label={t.management.leave.type} htmlFor="type" required error={errors.type?.[0]}>
            <Select id="type" name="type" defaultValue="ANNUAL" required>
              {LEAVE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {t.management.leaveTypes[type]}
                </option>
              ))}
            </Select>
          </Field>
          <div className="hidden sm:block" />
          <Field label={t.management.leave.start} htmlFor="startDate" required error={errors.startDate?.[0]}>
            <Input id="startDate" name="startDate" type="date" invalid={Boolean(errors.startDate)} required />
          </Field>
          <Field
            label={t.management.leave.end}
            htmlFor="endDate"
            required
            hint={t.management.leave.daysHint}
            error={errors.endDate?.[0]}
          >
            <Input id="endDate" name="endDate" type="date" invalid={Boolean(errors.endDate)} required />
          </Field>
          <Field label={t.management.leave.reason} htmlFor="reason" error={errors.reason?.[0]} className="sm:col-span-2">
            <Textarea id="reason" name="reason" rows={3} invalid={Boolean(errors.reason)} />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-56">
          <SubmitButton pendingLabel={t.common.loading}>
            {saving ? t.common.loading : t.management.leave.requestTitle}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
