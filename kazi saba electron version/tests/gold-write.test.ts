import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GoldWriteError,
  assertNotDuplicateKyc,
  availableFineAt,
  goldBalanceFromMovements,
  goldPurchaseRowsFromInput,
  goldSaleMovementRow,
  goldSaleRowsFromInput,
  goldTransferRowsFromInput,
  kycDecisionPatch,
  kycRowFromInput,
  parseGoldPurchaseInput,
  parseGoldSaleInput,
  parseGoldTransferInput,
  parseKycDecisionInput,
  parseKycInput,
  parseTransferReceiveInput,
  purityFraction,
  purchaseCustodyRows,
  transferReceiveRows,
} from "../src/desktop/gold-write.js";

const kycInput = {
  legalName: "Saba Minerals Ltd",
  sellerType: "COMPANY",
  idType: "TIN",
  idNumber: "123-456-789",
  phone: "+255700000000",
  email: "seller@example.com",
  address: "Mwanza",
  beneficialOwner: "Owner",
  licenceRef: "LIC-1",
  sourceNotes: "Licensed dealer",
  riskRating: "LOW",
  pepStatus: false,
  sanctionsChecked: true,
  notes: null,
};

describe("seller due diligence", () => {
  it("builds a pending seller row from the accepted fields", () => {
    const parsed = parseKycInput(kycInput);
    const row = kycRowFromInput(parsed, { createdById: "user-000001" });
    assert.equal(row.status, "PENDING");
    assert.equal(row.createdById, "user-000001");
    assert.equal(row.riskRating, "LOW");
    assert.equal(row.sanctionsChecked, true);
    assert.equal(row.email, "seller@example.com");
  });

  it("rejects a seller without a legal name", () => {
    assert.throws(() => parseKycInput({ ...kycInput, legalName: "ab" }), GoldWriteError);
  });

  it("refuses a second file for the same identification document", () => {
    const existing = [kycRowFromInput(parseKycInput(kycInput), { createdById: "user-000001" })];
    assert.throws(
      () => assertNotDuplicateKyc(existing, { idType: "TIN", idNumber: "123-456-789" }),
      GoldWriteError,
    );
    assert.doesNotThrow(() =>
      assertNotDuplicateKyc(existing, { idType: "NIDA", idNumber: "123-456-789" }),
    );
  });

  it("requires a reason when rejecting and records the review", () => {
    assert.throws(() =>
      parseKycDecisionInput({ id: "seller-000001", decision: "reject", note: "" }),
    );
    const parsed = parseKycDecisionInput({ id: "seller-000001", decision: "reject", note: "Stolen papers" });
    const patch = kycDecisionPatch({ ...parsed, userId: "user-000002", reviewedAt: "2026-01-01T00:00:00.000Z" });
    assert.equal(patch.status, "REJECTED");
    assert.equal(patch.reviewedById, "user-000002");
    assert.equal(patch.reviewNote, "Stolen papers");
  });
});

describe("gold purchases", () => {
  const parsed = parseGoldPurchaseInput({
    purchaseDate: "2026-02-10",
    kycId: "seller-000001",
    grossWeight: 100,
    purity: 99.5,
    unitPriceTzs: 120_000,
    deductions: 50_000,
    paymentMethod: "CASH",
    paymentReference: "",
    notes: "",
  });

  it("converts percent purity to the stored fraction", () => {
    assert.equal(purityFraction(99.5), 0.995);
  });

  it("prices the fine gold and raises the pending clearance", () => {
    const rows = goldPurchaseRowsFromInput(parsed, {
      createdById: "user-000001",
      sellerName: "Saba Minerals Ltd",
    });
    // 100 g at 99.5% = 99.5 g fine; 99.5 × 120,000 = 11,940,000; less 50,000.
    assert.equal(rows.purchase.fineWeight, "99.5");
    assert.equal(rows.purchase.grossValue, "11940000");
    assert.equal(rows.purchase.netPayable, "11890000");
    assert.equal(rows.purchase.status, "SUBMITTED");
    assert.equal(rows.clearance.sourceType, "gold_purchase");
    assert.equal(rows.clearance.id, `fc-${String(rows.purchase.id)}`);
    assert.equal(rows.clearance.amount, "11890000");
  });

  it("refuses deductions larger than the value of the gold", () => {
    assert.throws(
      () =>
        goldPurchaseRowsFromInput(parseGoldPurchaseInput({
          purchaseDate: "2026-02-10",
          kycId: "seller-000001",
          grossWeight: 1,
          purity: 50,
          unitPriceTzs: 1_000,
          deductions: 900,
          paymentMethod: "CASH",
          paymentReference: "",
          notes: "",
        }), { createdById: "user-000001", sellerName: "Seller" }),
      GoldWriteError,
    );
  });

  it("creates the lot and its receipt when the cleared purchase is taken into custody", () => {
    const rows = purchaseCustodyRows(
      { id: "purchase-000001", grossWeight: "10", fineWeight: "9.5", purity: "0.95" },
      { locationId: "loc-000001", userId: "user-000002", sellerName: "Seller", at: "2026-02-11T00:00:00.000Z" },
    );
    assert.equal(rows.patch.status, "RECEIVED");
    assert.equal(rows.lot.locationId, "loc-000001");
    assert.equal(rows.movement.type, "RECEIPT");
    assert.equal(rows.movement.lotId, rows.lot.id);
    assert.equal(rows.movement.fineWeight, "9.5");
  });
});

describe("gold transfers", () => {
  const parsed = parseGoldTransferInput({
    transferDate: "2026-03-01",
    fromLocationId: "loc-000001",
    toLocationId: "loc-000002",
    grossWeight: 20,
    purity: 90,
    notes: "",
  });

  it("refuses the same source and destination", () => {
    assert.throws(
      () =>
        parseGoldTransferInput({
          transferDate: "2026-03-01",
          fromLocationId: "loc-000001",
          toLocationId: "loc-000001",
          grossWeight: 20,
          purity: 90,
          notes: "",
        }),
      GoldWriteError,
    );
  });

  it("dispatches the gold and records the movement out", () => {
    const rows = goldTransferRowsFromInput(parsed, { createdById: "user-000001" });
    assert.equal(rows.transfer.fineWeight, "18");
    assert.equal(rows.transfer.status, "IN_TRANSIT");
    assert.equal(rows.movement.type, "TRANSFER_OUT");
    assert.equal(rows.movement.locationId, "loc-000001");
  });

  it("receives a dispatched transfer into the destination", () => {
    const parsedReceive = parseTransferReceiveInput({ id: "transfer-000001", receiveNote: "Sealed" });
    const rows = transferReceiveRows(
      {
        id: parsedReceive.id,
        toLocationId: "loc-000002",
        grossWeight: "20",
        fineWeight: "18",
        purity: "0.9",
      },
      { userId: "user-000002", at: "2026-03-02T00:00:00.000Z" },
    );
    assert.equal(rows.patch.status, "RECEIVED");
    assert.equal(rows.movement.type, "TRANSFER_IN");
    assert.equal(rows.movement.locationId, "loc-000002");
  });

  it("subtracts submitted sales from the balance at a location", () => {
    const movements = [
      { locationId: "loc-000001", type: "RECEIPT", fineWeight: "10" },
      { locationId: "loc-000001", type: "TRANSFER_OUT", fineWeight: "2" },
      { locationId: "loc-000002", type: "RECEIPT", fineWeight: "5" },
    ];
    assert.deepEqual([...goldBalanceFromMovements(movements)], [
      ["loc-000001", 8],
      ["loc-000002", 5],
    ]);
    const sales = [
      { locationId: "loc-000001", status: "SUBMITTED", fineWeight: "3" },
      { locationId: "loc-000001", status: "APPROVED", fineWeight: "4" },
    ];
    assert.equal(availableFineAt(movements, sales, "loc-000001"), 5);
  });
});

describe("gold sales", () => {
  const parsed = parseGoldSaleInput({
    saleDate: "2026-04-01",
    buyerName: "Buyer One",
    buyerContact: "+255711111111",
    locationId: "loc-000001",
    grossWeight: 12,
    purity: 99,
    unitPriceTzs: 150_000,
    paymentMethod: "BANK_TRANSFER",
    paymentReference: "REF-1",
    notes: "",
  });

  it("prices the sale and raises the pending clearance", () => {
    const rows = goldSaleRowsFromInput(parsed, { createdById: "user-000001" });
    // 12 g at 99% = 11.88 g fine; 11.88 × 150,000 = 1,782,000.
    assert.equal(rows.sale.fineWeight, "11.88");
    assert.equal(rows.totalTzs, 1_782_000);
    assert.equal(rows.sale.status, "SUBMITTED");
    assert.equal(rows.clearance.sourceType, "gold_sale");
    assert.equal(rows.clearance.id, `fc-${String(rows.sale.id)}`);
  });

  it("takes the fine gold out of custody once the sale clears", () => {
    const rows = goldSaleRowsFromInput(parsed, { createdById: "user-000001" });
    const movement = goldSaleMovementRow(rows.sale, {
      userId: "user-000002",
      at: "2026-04-01T00:00:00.000Z",
    });
    assert.equal(movement.type, "SALE");
    assert.equal(movement.fineWeight, "11.88");
    assert.equal(movement.locationId, "loc-000001");
    assert.equal(movement.createdById, "user-000002");
  });

  it("requires a buyer name", () => {
    assert.throws(
      () => parseGoldSaleInput({ ...parsed, buyerName: "" }),
      GoldWriteError,
    );
  });
});

describe("validation shared with the website", () => {
  const purchase = {
    purchaseDate: "2026-02-10",
    kycId: "seller-000001",
    grossWeight: 1,
    unitPriceTzs: 1_000,
    deductions: 0,
    paymentMethod: "CASH",
  };
  const transfer = {
    transferDate: "2026-02-10",
    fromLocationId: "loc-000001",
    toLocationId: "loc-000002",
    grossWeight: 1,
  };
  const sale = {
    saleDate: "2026-02-10",
    buyerName: "Buyer",
    locationId: "loc-000001",
    grossWeight: 1,
    unitPriceTzs: 1_000,
  };

  it("rejects purity outside 1%–100% before the server has to", () => {
    for (const purity of [0, 0.5, 101]) {
      assert.throws(
        () => parseGoldPurchaseInput({ ...purchase, purity }),
        (error) => error instanceof GoldWriteError && Boolean(error.fieldErrors.purity),
      );
      assert.throws(
        () => parseGoldTransferInput({ ...transfer, purity }),
        (error) => error instanceof GoldWriteError && Boolean(error.fieldErrors.purity),
      );
      assert.throws(
        () => parseGoldSaleInput({ ...sale, purity }),
        (error) => error instanceof GoldWriteError && Boolean(error.fieldErrors.purity),
      );
    }
  });

  it("rejects an invalid seller email like the registration form", () => {
    assert.throws(
      () => parseKycInput({ ...kycInput, email: "not-an-email" }),
      (error) => error instanceof GoldWriteError && Boolean(error.fieldErrors.email),
    );
  });
});
