"use client";

import {
  approveWorkOrderAction,
  cancelWorkOrderAction,
  completeWorkOrderAction,
  startWorkOrderAction,
} from "@/app/(app)/engineering/actions";
import type { EngActionState } from "@/lib/engineering/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { useToast } from "@/components/ui/toast";
import { desktopBridge, desktopIsOffline } from "@/lib/desktop/bridge";
import { useEngineeringAction } from "./use-engineering-action";

function ErrorAlert({ state }: { state: EngActionState }) {
  if (state.status !== "error" || !state.message) return null;
  return <ActionErrorToast message={state.message} />;
}

export function WorkOrderApprovalActions({ t, orderId }: { t: Dictionary; orderId: string }) {
  const { toast } = useToast();
  const approve = useEngineeringAction(approveWorkOrderAction);
  const cancel = useEngineeringAction(cancelWorkOrderAction);

  // The page shows the cloud record, which only changes after the outbox
  // uploads, so confirm the local decision here.
  async function confirmOfflineSave(onlineMessage: string) {
    toast(
      "success",
      (await desktopIsOffline()) ? t.engineering.maintenance.savedOffline : onlineMessage,
    );
  }

  return (
    <div className="space-y-3">
      <ErrorAlert state={approve.state} />
      <ErrorAlert state={cancel.state} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <form
          onSubmit={(event) =>
            void approve.submit(event, async () => {
              await desktopBridge()!.actOnWorkOrder({ id: orderId, action: "approve" });
              await confirmOfflineSave(t.engineering.maintenance.approvedSaved);
            })
          }
        >
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="offlinePending" value={approve.pending ? "1" : "0"} />
          <SubmitButton pendingLabel={t.common.loading} variant="success" className="sm:w-44">
            {t.engineering.maintenance.approve}
          </SubmitButton>
        </form>
        <form
          onSubmit={(event) =>
            void cancel.submit(event, async () => {
              await desktopBridge()!.actOnWorkOrder({ id: orderId, action: "cancel" });
              await confirmOfflineSave(t.engineering.maintenance.cancelledSaved);
            })
          }
        >
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="offlinePending" value={cancel.pending ? "1" : "0"} />
          <SubmitButton pendingLabel={t.common.loading} variant="secondary" className="sm:w-48 text-danger">
            {t.engineering.maintenance.cancelRequest}
          </SubmitButton>
        </form>
      </div>
    </div>
  );
}

export function StartWorkOrderForm({ t, orderId }: { t: Dictionary; orderId: string }) {
  const { toast } = useToast();
  const { state, pending, submit } = useEngineeringAction(startWorkOrderAction);

  return (
    <form
      onSubmit={(event) =>
        void submit(event, async () => {
          await desktopBridge()!.actOnWorkOrder({ id: orderId, action: "start" });
          toast(
            "success",
            (await desktopIsOffline())
              ? t.engineering.maintenance.savedOffline
              : t.engineering.maintenance.startedSaved,
          );
        })
      }
      className="space-y-3"
    >
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      <ErrorAlert state={state} />
      <SubmitButton pendingLabel={t.common.loading} variant="navy" className="sm:w-48">
        {t.engineering.maintenance.start}
      </SubmitButton>
    </form>
  );
}

export function CompleteWorkOrderForm({ t, orderId }: { t: Dictionary; orderId: string }) {
  const { toast } = useToast();
  const { state, pending, submit } = useEngineeringAction(completeWorkOrderAction);
  const errors = state.fieldErrors ?? {};

  return (
    <form
      onSubmit={(event) =>
        void submit(event, async (form) => {
          function value(key: string): string {
            const entry = form.get(key);
            return typeof entry === "string" ? entry.trim() : "";
          }
          const cost = value("costTzs");
          await desktopBridge()!.actOnWorkOrder({
            id: orderId,
            action: "complete",
            resolution: value("resolution"),
            costTzs: cost === "" ? null : Number(cost),
            payee: value("payee") || null,
          });
          toast(
            "success",
            (await desktopIsOffline())
              ? t.engineering.maintenance.savedOffline
              : t.engineering.maintenance.completedSaved,
          );
        })
      }
      className="space-y-4"
      noValidate
    >
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="offlinePending" value={pending ? "1" : "0"} />
      <ErrorAlert state={state} />
      <Field
        label={t.engineering.maintenance.resolution}
        htmlFor="resolution"
        required
        error={errors.resolution?.[0]}
      >
        <Textarea id="resolution" name="resolution" rows={3} invalid={Boolean(errors.resolution)} required />
      </Field>
      <Field label={t.engineering.maintenance.cost} htmlFor="costTzs" error={errors.costTzs?.[0]}>
        <Input
          id="costTzs"
          name="costTzs"
          type="number"
          step="0.01"
          min="0"
          inputMode="decimal"
          invalid={Boolean(errors.costTzs)}
        />
      </Field>
      <Field
        label={t.engineering.maintenance.payee}
        htmlFor="payee"
        hint={t.engineering.maintenance.costClearance}
        error={errors.payee?.[0]}
      >
        <Input
          id="payee"
          name="payee"
          type="text"
          maxLength={160}
          invalid={Boolean(errors.payee)}
        />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="success" className="sm:w-56">
        {t.engineering.maintenance.complete}
      </SubmitButton>
    </form>
  );
}
