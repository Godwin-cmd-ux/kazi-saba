"use client";

import { closeSafetyInspectionAction } from "@/app/(app)/engineering/actions";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";
import { useEngineeringAction } from "@/components/engineering/use-engineering-action";

export function SafetyCloseForm({ t, inspectionId }: { t: Dictionary; inspectionId: string }) {
  const { toast } = useToast();
  const { state, pending, submit } = useEngineeringAction(closeSafetyInspectionAction);
  const errors = state.fieldErrors ?? {};

  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          const closeNote = form.get("closeNote");
          await desktopBridge()!.closeSafetyInspection({
            id: inspectionId,
            closeNote: typeof closeNote === "string" && closeNote.trim() ? closeNote.trim() : null,
          });
          // The detail page reads the cloud record, which only changes after the
          // outbox uploads, so confirm the local close here instead of
          // navigating to a page an offline client cannot load.
          toast(
            "success",
            (await desktopIsOffline())
              ? t.engineering.safety.savedOffline
              : t.engineering.safety.closed,
          );
        })
      }
      className="space-y-3"
      noValidate
    >
      <input type="hidden" name="inspectionId" value={inspectionId} />
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Field label={t.engineering.safety.closeNote} htmlFor="closeNote" error={errors.closeNote?.[0]}>
        <Textarea id="closeNote" name="closeNote" rows={2} invalid={Boolean(errors.closeNote)} />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="success" className="sm:w-56">
        {t.engineering.safety.close}
      </SubmitButton>
    </form>
  );
}
