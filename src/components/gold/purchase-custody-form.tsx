"use client";

import { useActionState } from "react";
import { receivePurchaseAction } from "@/app/(app)/gold/actions";
import { initialGoldState, type GoldActionState } from "@/lib/gold/form-state";
import type { Dictionary } from "@/i18n";
import { Field, Select, Textarea } from "@/components/ui/field";
import { ActionErrorToast } from "@/components/ui/flash-toast";
import { SubmitButton } from "@/components/auth/submit-button";

export function PurchaseCustodyForm({
  t,
  purchaseId,
  locations,
}: {
  t: Dictionary;
  purchaseId: string;
  locations: { id: string; label: string }[];
}) {
  const p = t.gold.purchases;
  const [state, formAction] = useActionState<GoldActionState, FormData>(
    receivePurchaseAction,
    initialGoldState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="purchaseId" value={purchaseId} />
      {state.status === "error" && state.message ? <ActionErrorToast message={state.message} /> : null}
      <Field label={p.custodyLocation} htmlFor="locationId" required error={errors.locationId?.[0]}>
        <Select id="locationId" name="locationId" defaultValue="" invalid={Boolean(errors.locationId)} required>
          <option value="">{t.management.fields.selectOption}</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={p.custodyNote} htmlFor="custodyNote">
        <Textarea id="custodyNote" name="custodyNote" rows={2} maxLength={600} />
      </Field>
      <SubmitButton pendingLabel={t.common.loading} variant="navy">
        {p.receive}
      </SubmitButton>
    </form>
  );
}
