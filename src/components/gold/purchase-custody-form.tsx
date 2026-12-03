"use client";

import { useActionState, useState } from "react";
import { receivePurchaseAction } from "@/app/(app)/gold/actions";
import { initialGoldState, type GoldActionState } from "@/lib/gold/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";
import { desktopBridge } from "@/lib/desktop/bridge";

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const marker = text.lastIndexOf("Error: ");
  return marker >= 0 ? text.slice(marker + 7) : text;
}

export function PurchaseCustodyForm({
  t,
  purchaseId,
  locations,
  onReceived,
}: {
  t: Dictionary;
  purchaseId: string;
  locations: { id: string; label: string }[];
  onReceived?: () => void;
}) {
  const p = t.gold.purchases;
  const [state, formAction] = useActionState<GoldActionState, FormData>(
    receivePurchaseAction,
    initialGoldState,
  );
  const errors = state.fieldErrors ?? {};
  const [locationId, setLocationId] = useState("");
  const [custodyNote, setCustodyNote] = useState("");
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);

  return (
    <form
      action={formAction}
      className="space-y-3"
      onSubmit={(event) => {
        const bridge = desktopBridge();
        if (!bridge) return;
        event.preventDefault();
        void (async () => {
          try {
            await bridge.receiveGoldPurchase({ purchaseId, locationId, custodyNote });
            onReceived?.();
          } catch (error) {
            setOfflineMessage(errorMessage(error));
          }
        })();
      }}
    >
      <input type="hidden" name="purchaseId" value={purchaseId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      {offlineMessage ? <ActionErrorToast message={offlineMessage} /> : null}
      <Field label={p.custodyLocation} htmlFor="locationId" required error={errors.locationId?.[0]}>
        <Select
          id="locationId"
          name="locationId"
          value={locationId}
          onChange={(event) => setLocationId(event.currentTarget.value)}
          invalid={Boolean(errors.locationId)}
          required
        >
          <option value="">{t.management.fields.selectOption}</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={p.custodyNote} htmlFor="custodyNote">
        <Textarea
          id="custodyNote"
          name="custodyNote"
          rows={2}
          maxLength={600}
          value={custodyNote}
          onChange={(event) => setCustodyNote(event.currentTarget.value)}
        />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {p.receive}
      </SubmitButton>
    </form>
  );
}
