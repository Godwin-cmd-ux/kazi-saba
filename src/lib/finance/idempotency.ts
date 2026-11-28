import { createHash } from "node:crypto";

export function salePaymentIdempotencyKey(input: {
  userId: string;
  saleId: string;
  amount: number;
  paidAt: Date;
  method: string;
  reference?: string | null;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        "sale_payment",
        input.userId,
        input.saleId,
        input.amount,
        input.paidAt.toISOString().slice(0, 10),
        input.method,
        input.reference ?? "",
      ]),
    )
    .digest("hex");
}
