"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createProductionReportAction } from "@/app/(app)/engineering/actions";
import { toDateInput, todayUtc } from "@/lib/hr/format";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";
import { useEngineeringAction } from "@/components/engineering/use-engineering-action";

const SHIFTS = ["DAY", "NIGHT"] as const;

export function ProductionForm({
  t,
  machines,
  cancelHref,
}: {
  t: Dictionary;
  machines: { id: string; label: string }[];
  cancelHref: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const { state, pending, submit } = useEngineeringAction(createProductionReportAction);
  const errors = state.fieldErrors ?? {};

  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          function value(key: string): string {
            const entry = form.get(key);
            return typeof entry === "string" ? entry.trim() : "";
          }
          await desktopBridge()!.saveProductionReport({
            reportDate: value("reportDate"),
            shift: value("shift") || "DAY",
            machineId: value("machineId") || null,
            tonsMilled: Number(value("tonsMilled")),
            goldProduced: Number(value("goldProduced")),
            notes: value("notes") || null,
          });
          // Offline the register page cannot be fetched, so confirm the local
          // save in place; the outbox uploads it when the connection returns.
          if (await desktopIsOffline()) {
            toast("success", t.engineering.production.savedOffline);
            return;
          }
          router.push("/engineering/production?saved=created");
        })
      }
      className="space-y-5"
      noValidate
    >
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field label={t.engineering.production.reportDate} htmlFor="reportDate" required error={errors.reportDate?.[0]}>
            <Input
              id="reportDate"
              name="reportDate"
              type="date"
              defaultValue={toDateInput(todayUtc())}
              invalid={Boolean(errors.reportDate)}
              required
            />
          </Field>
          <Field label={t.engineering.production.shift} htmlFor="shift" required error={errors.shift?.[0]}>
            <Select id="shift" name="shift" defaultValue="DAY" required>
              {SHIFTS.map((shift) => (
                <option key={shift} value={shift}>
                  {t.engineering.production.shifts[shift]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t.engineering.production.machine}
            htmlFor="machineId"
            hint={t.engineering.production.noMachine}
            error={errors.machineId?.[0]}
            className="sm:col-span-2"
          >
            <Select id="machineId" name="machineId" defaultValue="" invalid={Boolean(errors.machineId)}>
              <option value="">{t.engineering.production.noMachine}</option>
              {machines.map((machine) => (
                <option key={machine.id} value={machine.id}>
                  {machine.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.engineering.production.tonsMilled} htmlFor="tonsMilled" required error={errors.tonsMilled?.[0]}>
            <Input
              id="tonsMilled"
              name="tonsMilled"
              type="number"
              step="0.01"
              min="0"
              inputMode="decimal"
              invalid={Boolean(errors.tonsMilled)}
              required
            />
          </Field>
          <Field label={t.engineering.production.goldProduced} htmlFor="goldProduced" required error={errors.goldProduced?.[0]}>
            <Input
              id="goldProduced"
              name="goldProduced"
              type="number"
              step="0.001"
              min="0"
              inputMode="decimal"
              invalid={Boolean(errors.goldProduced)}
              required
            />
          </Field>
          <Field label={t.engineering.production.notes} htmlFor="notes" error={errors.notes?.[0]} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={3} invalid={Boolean(errors.notes)} />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-64">
          <SubmitButton pendingLabel={t.common.loading}>{t.engineering.submitProduction}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
