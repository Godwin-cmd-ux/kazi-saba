import assert from "node:assert/strict";
import { test } from "node:test";
import { canWrite, resourceDefinition, writableFieldsFor } from "@/lib/desktop-sync/resources";
import type { SessionUser } from "@/lib/auth/session";

function user(permissions: string[], roleKey = "procurement_officer"): SessionUser {
  return {
    id: "user-procurement-1",
    email: "officer@kazisaba.co.tz",
    fullName: "Procurement Officer",
    status: "ACTIVE",
    locale: "EN",
    department: null,
    position: null,
    employee: null,
    roles: [{ id: "role-1", key: roleKey, name: roleKey, nameSw: roleKey }],
    permissions,
  };
}

test("suppliers are writable only by the register permission and never deleted", () => {
  const definition = resourceDefinition("Supplier")!;
  assert.ok(definition.write);
  assert.deepEqual(writableFieldsFor(definition).sort(), [
    "address",
    "category",
    "contactName",
    "email",
    "isActive",
    "name",
    "notes",
    "phone",
    "tin",
  ]);
  assert.equal(canWrite(user(["procurement.suppliers.manage"]), definition, "CREATE"), true);
  assert.equal(canWrite(user(["procurement.suppliers.view"]), definition, "CREATE"), false);
  assert.equal(
    canWrite(user(["procurement.suppliers.manage"]), definition, "DELETE"),
    false,
    "suppliers are registered once, never removed",
  );
});

test("raising and deciding a requisition need different permissions", () => {
  const definition = resourceDefinition("Requisition")!;
  assert.ok(definition.write);
  const creator = user(["procurement.requisitions.create"]);
  const approver = user(["procurement.requisitions.approve"]);

  assert.equal(canWrite(creator, definition, "CREATE"), true);
  assert.equal(canWrite(creator, definition, "UPDATE"), false);
  assert.equal(canWrite(approver, definition, "UPDATE"), true);
  assert.equal(canWrite(approver, definition, "CREATE"), false);
  assert.equal(canWrite(approver, definition, "DELETE"), false);

  const fields = writableFieldsFor(definition);
  assert.ok(fields.includes("status"));
  assert.ok(fields.includes("decisionNote"));
  assert.ok(!fields.includes("seq"), "the formatted number is server-owned");
  assert.ok(!fields.includes("createdById"), "the creator is stamped from the session");
});

test("requisition lines are read-only because their totals belong to the request", () => {
  const definition = resourceDefinition("RequisitionLine")!;
  assert.equal(definition.write, undefined);
  assert.deepEqual(writableFieldsFor(definition), []);
  assert.equal(canWrite(user(["procurement.requisitions.create"]), definition, "CREATE"), false);
});

test("sourcing writes need the rfq, quotation and order permissions respectively", () => {
  const rfq = resourceDefinition("Rfq")!;
  const quotation = resourceDefinition("Quotation")!;
  const order = resourceDefinition("PurchaseOrder")!;

  assert.equal(canWrite(user(["procurement.rfq.create"]), rfq, "CREATE"), true);
  assert.equal(canWrite(user(["procurement.rfq.view"]), rfq, "CREATE"), false);
  assert.equal(canWrite(user(["procurement.rfq.create"]), rfq, "UPDATE"), false);

  assert.equal(canWrite(user(["procurement.quotations.submit"]), quotation, "CREATE"), true);
  assert.equal(canWrite(user(["procurement.quotations.view"]), quotation, "CREATE"), false);
  assert.equal(canWrite(user(["procurement.quotations.submit"]), quotation, "DELETE"), false);

  assert.equal(canWrite(user(["procurement.purchase_orders.create"]), order, "CREATE"), true);
  assert.equal(canWrite(user(["procurement.purchase_orders.create"]), order, "UPDATE"), false);

  assert.equal(resourceDefinition("QuotationLine")!.write, undefined);
  assert.equal(resourceDefinition("PurchaseOrderLine")!.write, undefined);
});

test("receipts post with a second permission and invoices pay with theirs", () => {
  const receipt = resourceDefinition("GoodsReceipt")!;
  assert.equal(canWrite(user(["procurement.receipts.create"]), receipt, "CREATE"), true);
  assert.equal(canWrite(user(["procurement.receipts.create"]), receipt, "UPDATE"), false);
  assert.equal(canWrite(user(["procurement.receipts.post"]), receipt, "UPDATE"), true);
  assert.equal(canWrite(user(["procurement.receipts.post"]), receipt, "DELETE"), false);

  const invoice = resourceDefinition("SupplierInvoice")!;
  assert.equal(canWrite(user(["procurement.invoices.create"]), invoice, "CREATE"), true);
  assert.equal(canWrite(user(["procurement.invoices.create"]), invoice, "UPDATE"), false);
  assert.equal(canWrite(user(["procurement.invoices.pay"]), invoice, "UPDATE"), true);
  assert.equal(canWrite(user(["procurement.invoices.pay"]), invoice, "DELETE"), false);
  assert.equal(resourceDefinition("GoodsReceiptLine")!.write, undefined);
});
