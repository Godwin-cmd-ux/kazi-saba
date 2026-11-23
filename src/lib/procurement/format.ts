import type { StatusKey } from "@/components/ui/badge";

const pad = (value: number, width: number) => String(value).padStart(width, "0");
const compactDate = (date: Date) =>
  `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1, 2)}${pad(date.getUTCDate(), 2)}`;

export const supplierCode = (seq: number) => `KS-SUP-${pad(seq, 4)}`;
export const requisitionNumber = (seq: number, date: Date) =>
  `KS-REQ-${compactDate(date)}-${pad(seq, 3)}`;
export const rfqNumber = (seq: number, date: Date) => `KS-RFQ-${compactDate(date)}-${pad(seq, 3)}`;
export const purchaseOrderNumber = (seq: number, date: Date) =>
  `KS-PO-${compactDate(date)}-${pad(seq, 3)}`;
export const goodsReceiptNumber = (seq: number, date: Date) =>
  `KS-GRN-${compactDate(date)}-${pad(seq, 3)}`;
export const supplierInvoiceNumber = (seq: number) => `KS-SINV-${pad(seq, 4)}`;

const statuses: Record<string, StatusKey> = {
  SUBMITTED: "submitted",
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
  OPEN: "underReview",
  AWARDED: "approved",
  CANCELLED: "cancelled",
  RECEIVED: "received",
  SELECTED: "approved",
  DECLINED: "cancelled",
  POSTED: "posted",
  PAID: "paid",
  ACTIVE: "active",
  INACTIVE: "inactive",
};

export function procurementStatusKey(status: string): StatusKey {
  return statuses[status] ?? "pending";
}
