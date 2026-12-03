import assert from "node:assert/strict";
import test from "node:test";
import {
  calculationOutstanding,
  localOutstanding,
  parseTaxAssessmentInput,
  parseTaxPaymentInput,
  TaxWriteError,
  taxAssessmentRow,
  taxPaymentRow,
} from "../src/desktop/tax-write.js";

const assessment = {
  calculationId: "calc-1234",
  assessedAmount: "1250000.455",
  assessmentDate: "2026-12-01",
  assessmentReference: "TRA/2026/0042",
  externalAssessmentConfirmed: true,
};

const payment = {
  calculationId: "calc-1234",
  paymentAmount: "500000",
  paymentDate: "2026-12-05",
  paymentReference: "TRA RECEIPT 991",
  externalPaymentConfirmed: true,
};

test("an assessment needs the amount, date, reference and confirmation", () => {
  const parsed = parseTaxAssessmentInput(assessment);
  assert.equal(parsed.assessedAmount, 1250000.46);
  assert.equal(parsed.assessmentReference, "TRA/2026/0042");

  try {
    parseTaxAssessmentInput({
      ...assessment,
      assessedAmount: -1,
      assessmentDate: "2026-02-30",
      assessmentReference: "x",
      externalAssessmentConfirmed: false,
    });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof TaxWriteError);
    assert.ok(error.fieldErrors.assessedAmount);
    assert.ok(error.fieldErrors.assessmentDate);
    assert.ok(error.fieldErrors.assessmentReference);
    assert.ok(error.fieldErrors.externalAssessmentConfirmed);
  }

  assert.throws(() => parseTaxAssessmentInput({ ...assessment, calculationId: "x" }), TaxWriteError);

  assert.deepEqual(taxAssessmentRow(parsed, { userId: "user-1" }), {
    assessedAmount: "1250000.46",
    status: "ASSESSED",
    updatedById: "user-1",
  });
});

test("a payment needs a positive amount, a date, a reference and confirmation", () => {
  const parsed = parseTaxPaymentInput(payment);
  assert.equal(parsed.paymentAmount, 500000);

  try {
    parseTaxPaymentInput({ ...payment, paymentAmount: 0, paymentDate: "x", paymentReference: "", externalPaymentConfirmed: false });
    assert.fail("expected validation to fail");
  } catch (error) {
    assert.ok(error instanceof TaxWriteError);
    assert.ok(error.fieldErrors.paymentAmount);
    assert.ok(error.fieldErrors.paymentDate);
    assert.ok(error.fieldErrors.paymentReference);
    assert.ok(error.fieldErrors.externalPaymentConfirmed);
  }
});

test("payments follow the assessed state and never exceed what is owed", () => {
  const parsed = parseTaxPaymentInput(payment);
  const outstanding = calculationOutstanding(1250000, 0);
  assert.equal(outstanding, 1250000);

  assert.deepEqual(
    taxPaymentRow({ status: "ASSESSED", assessedAmount: "1250000", paidAmount: "0" }, parsed, { userId: "user-1" }),
    {
      paidAmount: "500000",
      paidAt: "2026-12-05",
      status: "ASSESSED",
      updatedById: "user-1",
    },
  );

  assert.equal(
    taxPaymentRow({ status: "ASSESSED", assessedAmount: "1250000", paidAmount: "750000" }, parsed, { userId: "u" }).status,
    "PAID",
  );

  assert.throws(
    () => taxPaymentRow({ status: "PAID", assessedAmount: "1250000", paidAmount: "1250000" }, parsed, { userId: "u" }),
    TaxWriteError,
  );
  assert.throws(
    () => taxPaymentRow({ status: "ESTIMATED", assessedAmount: null, paidAmount: "0" }, parsed, { userId: "u" }),
    TaxWriteError,
  );
  assert.throws(
    () => taxPaymentRow({ status: "ASSESSED", assessedAmount: "100000", paidAmount: "0" }, parsed, { userId: "u" }),
    TaxWriteError,
  );

  assert.equal(
    localOutstanding({ assessedAmount: "1250000", paidAmount: "250000" }),
    1000000,
  );
  assert.equal(localOutstanding({ assessedAmount: null, paidAmount: "0" }), 0);
});
