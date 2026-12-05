"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSafetyInspectionAction } from "@/app/(app)/engineering/actions";
import { toDateInput, todayUtc } from "@/lib/hr/format";
import type { Dictionary } from "@/i18n";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { buttonClasses } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";
import { useEngineeringAction } from "@/components/engineering/use-engineering-action";

const TYPES = ["ROUTINE", "HAZARD", "INCIDENT"] as const;
const RISKS = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;

export function SafetyForm({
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
  const { state, pending, submit } = useEngineeringAction(createSafetyInspectionAction);
  const errors = state.fieldErrors ?? {};

  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          function value(key: string): string {
            const entry = form.get(key);
            return typeof entry === "string" ? entry.trim() : "";
          }
          await desktopBridge()!.saveSafetyInspection({
            inspectionDate: value("inspectionDate"),
            area: value("area"),
            machineId: value("machineId") || null,
            inspectionType: value("inspectionType") || "ROUTINE",
            riskLevel: value("riskLevel") || "LOW",
            findings: value("findings"),
            correctiveAction: value("correctiveAction") || null,
          });
          // Offline the register page cannot be fetched, so confirm the local
          // save in place; the outbox uploads it when the connection returns.
          if (await desktopIsOffline()) {
            toast("success", t.engineering.safety.savedOffline);
            return;
          }
          // The inspection exists only in the local profile until it
          // synchronizes, so return to the register, which renders the local
          // rows; its server-rendered detail page would not find it yet.
          router.push("/engineering/safety?saved=created");
        })
      }
      className="space-y-5"
      noValidate
    >
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}

      <section className="card">
        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
          <Field
            label={t.engineering.safety.inspectionDate}
            htmlFor="inspectionDate"
            required
            error={errors.inspectionDate?.[0]}
          >
            <Input
              id="inspectionDate"
              name="inspectionDate"
              type="date"
              defaultValue={toDateInput(todayUtc())}
              invalid={Boolean(errors.inspectionDate)}
              required
            />
          </Field>
          <Field label={t.engineering.safety.area} htmlFor="area" required error={errors.area?.[0]}>
            <Input id="area" name="area" invalid={Boolean(errors.area)} required />
          </Field>
          <Field label={t.engineering.safety.machine} htmlFor="machineId" error={errors.machineId?.[0]}>
            <Select id="machineId" name="machineId" defaultValue="" invalid={Boolean(errors.machineId)}>
              <option value="">{t.management.fields.none}</option>
              {machines.map((machine) => (
                <option key={machine.id} value={machine.id}>
                  {machine.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.engineering.safety.type} htmlFor="inspectionType" required error={errors.inspectionType?.[0]}>
            <Select id="inspectionType" name="inspectionType" defaultValue="ROUTINE" required>
              {TYPES.map((type) => (
                <option key={type} value={type}>
                  {t.engineering.safety.types[type]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.engineering.safety.risk} htmlFor="riskLevel" required error={errors.riskLevel?.[0]}>
            <Select id="riskLevel" name="riskLevel" defaultValue="LOW" required>
              {RISKS.map((risk) => (
                <option key={risk} value={risk}>
                  {t.engineering.safety.risks[risk]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label={t.engineering.safety.findings}
            htmlFor="findings"
            required
            error={errors.findings?.[0]}
            className="sm:col-span-2"
          >
            <Textarea id="findings" name="findings" rows={4} invalid={Boolean(errors.findings)} required />
          </Field>
          <Field
            label={t.engineering.safety.corrective}
            htmlFor="correctiveAction"
            error={errors.correctiveAction?.[0]}
            className="sm:col-span-2"
          >
            <Textarea id="correctiveAction" name="correctiveAction" rows={3} invalid={Boolean(errors.correctiveAction)} />
          </Field>
        </div>
      </section>

      <div className="flex flex-col-reverse items-stretch justify-end gap-2 sm:flex-row sm:items-center">
        <Link href={cancelHref} className={buttonClasses({ variant: "secondary" })}>
          {t.common.cancel}
        </Link>
        <div className="sm:w-56">
          <SubmitButton pendingLabel={t.common.loading}>{t.engineering.logSafety}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
