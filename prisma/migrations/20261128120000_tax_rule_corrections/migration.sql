-- Align the seeded current rules with the official 2025/26 TRA reference.
UPDATE "CompanyTaxRule"
SET "effectiveFrom" = '2025-07-01',
    "notes" = 'Apply to statutory taxable income after deductions, capital allowances, adjustments and allowable loss relief; not gross revenue. Current default verified for periods from 1 July 2025; earlier periods require a verified historical rule.',
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'taxrule_cit_standard_20260701';

UPDATE "CompanyTaxRule"
SET "effectiveFrom" = '2025-07-01',
    "notes" = 'Net VAT is valid output tax less input tax plus adjustments. VAT-inclusive prices require price × rate / (100 + rate). Current default verified for periods from 1 July 2025; earlier periods require a verified historical rule.',
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'taxrule_vat_standard_20260701';

UPDATE "CompanyTaxRule"
SET "effectiveFrom" = '2025-07-01',
    "notes" = 'Separate from PAYE. Applies to employers with at least ten employees; verify headcount and liable emoluments. Current default verified for periods from 1 July 2025; earlier periods require a verified historical rule.',
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'taxrule_sdl_20260701';

UPDATE "CompanyTaxRule"
SET "label" = 'VAT — 16% electronic-payment discount',
    "configuration" = '{"basis":"net_vat","requiresVatRegistration":true,"requiresDiscountSupplyEvidence":true,"approvedElectronicPayment":true}'::jsonb,
    "notes" = 'Discount for supplies to unregistered VAT consumers paid through a bank or electronic payment system approved by the Commissioner General. Calculate only eligible supplies under this rule and confirm eligibility for each calculation.',
    "isActive" = false,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" = 'taxrule_vat_special_20250901';

CREATE UNIQUE INDEX "CompanyTaxCalculation_taxType_periodStart_periodEnd_ruleId_key"
ON "CompanyTaxCalculation"("taxType", "periodStart", "periodEnd", "ruleId");

ALTER TABLE "CompanyTaxCalculation"
ADD CONSTRAINT "CompanyTaxCalculation_assessed_amount_check"
CHECK ("assessedAmount" IS NULL OR "assessedAmount" >= 0);

ALTER TABLE "CompanyTaxCalculation"
ADD CONSTRAINT "CompanyTaxCalculation_paid_balance_check"
CHECK ("assessedAmount" IS NULL OR "paidAmount" <= "assessedAmount");
