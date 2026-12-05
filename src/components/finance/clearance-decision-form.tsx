"use client";

import { useId } from "react";
import { usePathname, useRouter } from "next/navigation";
import { decideClearanceAction } from "@/app/(app)/finance/clearance/actions";
import type { Dictionary } from "@/i18n";
import { Field, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/auth/submit-button";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";
import { useFinanceAction } from "./use-finance-action";

export function ClearanceDecisionForm({
  t,
  clearanceId,
  returnTo,
}: {
  t: Dictionary;
  clearanceId: string;
  returnTo?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { state, pending, submit } = useFinanceAction(decideClearanceAction);
  const { toast } = useToast();
  const x = t.finance.clearance;
  const noteId = useId();

  return (
    <form
      onSubmit={(event) => {
        const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const decision = submitter?.value === "REJECTED" ? "REJECTED" : "CLEARED";
        void submit(event, async (form) => {
          const note = form.get("note");
          await desktopBridge()!.decideClearance({
            id: clearanceId,
            decision,
            note: typeof note === "string" && note.trim() ? note.trim() : null,
          });
          // The desktop client decides on this computer, so the page shows the
          // cloud copy until it synchronizes: confirm the decision here rather
          // than waiting for a redirect the router would treat as a no-op.
          toast(
            "success",
            decision === "REJECTED" ? t.finance.saved.rejected : t.finance.saved.cleared,
          );
          if (await desktopIsOffline()) return;
          if (returnTo && returnTo.split("?")[0] !== pathname) {
            router.push(returnTo);
            return;
          }
          router.refresh();
        });
      }}
      className="space-y-4"
    >
      <input type="hidden" name="clearanceId" value={clearanceId} />
      <input type="hidden" name="returnTo" value={returnTo ?? ""} />
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Field label={x.decisionNote} htmlFor={noteId} error={state.fieldErrors?.note?.[0]}>
        <Textarea id={noteId} name="note" rows={3} maxLength={500} />
      </Field>
      <div className="flex flex-col gap-2 sm:flex-row">
        <SubmitButton name="decision" value="CLEARED" pendingLabel={t.common.loading} variant="success">
          {x.clear}
        </SubmitButton>
        <SubmitButton name="decision" value="REJECTED" pendingLabel={t.common.loading} variant="danger">
          {x.reject}
        </SubmitButton>
      </div>
    </form>
  );
}
