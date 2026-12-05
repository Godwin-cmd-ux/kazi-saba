"use client";

import { verifyElutionJobAction } from "@/app/(app)/engineering/actions";
import type { Dictionary } from "@/i18n";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";
import { useEngineeringAction } from "./use-engineering-action";

export function VerifyOutputForm({ t, jobId }: { t: Dictionary; jobId: string }) {
  const { toast } = useToast();
  const { state, pending, submit } = useEngineeringAction(verifyElutionJobAction);
  const errors = state.fieldErrors ?? {};

  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          function value(key: string): string {
            const entry = form.get(key);
            return typeof entry === "string" ? entry.trim() : "";
          }
          await desktopBridge()!.verifyElutionJob({
            id: jobId,
            actualVerifiedOutput: Number(value("actualVerifiedOutput")),
            verificationNote: value("verificationNote") || null,
          });
          // The detail page reads the cloud record, which only changes after the
          // outbox uploads, so confirm the local verification here.
          toast(
            "success",
            (await desktopIsOffline())
              ? t.engineering.elution.savedOffline
              : t.engineering.elution.verified,
          );
        })
      }
      className="space-y-4"
      noValidate
    >
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Field
        label={t.engineering.elution.actual}
        htmlFor="actualVerifiedOutput"
        required
        hint={t.engineering.elution.actualHint}
        error={errors.actualVerifiedOutput?.[0]}
      >
        <Input
          id="actualVerifiedOutput"
          name="actualVerifiedOutput"
          type="number"
          step="0.001"
          min="0"
          inputMode="decimal"
          invalid={Boolean(errors.actualVerifiedOutput)}
          required
        />
      </Field>
      <Field
        label={t.engineering.elution.verificationNote}
        htmlFor="verificationNote"
        error={errors.verificationNote?.[0]}
      >
        <Textarea id="verificationNote" name="verificationNote" rows={2} invalid={Boolean(errors.verificationNote)} />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="success" className="sm:w-56">
        {t.engineering.elution.verify}
      </SubmitButton>
    </form>
  );
}
