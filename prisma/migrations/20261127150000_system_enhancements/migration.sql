-- CreateEnum
CREATE TYPE "ExternalContractCategory" AS ENUM ('SUPPLIER', 'CONTRACTOR', 'SERVICE_PROVIDER', 'CONSULTANT', 'PARTNER', 'OTHER');

-- CreateEnum
CREATE TYPE "ExternalContractStatus" AS ENUM ('DRAFT', 'ACTIVE', 'COMPLETED', 'TERMINATED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "FinanceClearanceStatus" AS ENUM ('PENDING', 'CLEARED', 'REJECTED');

-- CreateEnum
CREATE TYPE "CompanyTaxType" AS ENUM ('CIT', 'VAT', 'WHT', 'SDL', 'OTHER');

-- CreateEnum
CREATE TYPE "CompanyTaxStatus" AS ENUM ('DRAFT', 'ESTIMATED', 'ASSESSED', 'PAID');

-- AlterTable
ALTER TABLE "ElutionJob" ADD COLUMN     "endedAt" TIMESTAMP(3),
ADD COLUMN     "responsibleEmployeeId" TEXT,
ADD COLUMN     "startedAt" TIMESTAMP(3),
ADD COLUMN     "totalHours" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "HrDocument" ADD COLUMN     "externalContractId" TEXT;

-- CreateTable
CREATE TABLE "ExternalContract" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "externalParty" TEXT NOT NULL,
    "contactName" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "category" "ExternalContractCategory" NOT NULL,
    "contractType" TEXT,
    "description" TEXT,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "valueTzs" DECIMAL(20,2),
    "terms" TEXT,
    "status" "ExternalContractStatus" NOT NULL DEFAULT 'ACTIVE',
    "archivedAt" TIMESTAMP(3),
    "archiveReason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExternalContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalContractEvent" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "oldValue" JSONB,
    "newValue" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalContractEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyTaxProfile" (
    "id" TEXT NOT NULL DEFAULT 'company',
    "legalName" TEXT,
    "tin" TEXT,
    "jurisdiction" TEXT NOT NULL DEFAULT 'TANZANIA_MAINLAND',
    "taxYearStartMonth" INTEGER,
    "configuration" JSONB NOT NULL DEFAULT '{}',
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyTaxProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyTaxRule" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "taxType" "CompanyTaxType" NOT NULL,
    "label" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "rate" DECIMAL(9,6) NOT NULL,
    "threshold" DECIMAL(20,2),
    "configuration" JSONB NOT NULL DEFAULT '{}',
    "sourceTitle" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyTaxRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyTaxCalculation" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "taxType" "CompanyTaxType" NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "status" "CompanyTaxStatus" NOT NULL DEFAULT 'DRAFT',
    "baseAmount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "deductions" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "adjustments" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "taxableAmount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "rate" DECIMAL(9,6) NOT NULL,
    "estimatedAmount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "assessedAmount" DECIMAL(20,2),
    "paidAmount" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "paidAt" TIMESTAMP(3),
    "ruleId" TEXT,
    "ruleSnapshot" JSONB NOT NULL,
    "inputs" JSONB NOT NULL,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyTaxCalculation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceClearance" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "departmentCode" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(20,2) NOT NULL,
    "status" "FinanceClearanceStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceClearance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceClearanceEvent" (
    "id" TEXT NOT NULL,
    "clearanceId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceClearanceEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExternalContract_seq_key" ON "ExternalContract"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalContract_reference_key" ON "ExternalContract"("reference");

-- CreateIndex
CREATE INDEX "ExternalContract_status_endDate_idx" ON "ExternalContract"("status", "endDate");

-- CreateIndex
CREATE INDEX "ExternalContract_externalParty_idx" ON "ExternalContract"("externalParty");

-- CreateIndex
CREATE INDEX "ExternalContractEvent_contractId_createdAt_idx" ON "ExternalContractEvent"("contractId", "createdAt");

-- CreateIndex
CREATE INDEX "CompanyTaxRule_taxType_effectiveFrom_idx" ON "CompanyTaxRule"("taxType", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyTaxRule_key_effectiveFrom_key" ON "CompanyTaxRule"("key", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyTaxCalculation_seq_key" ON "CompanyTaxCalculation"("seq");

-- CreateIndex
CREATE INDEX "CompanyTaxCalculation_taxType_periodStart_idx" ON "CompanyTaxCalculation"("taxType", "periodStart");

-- CreateIndex
CREATE INDEX "CompanyTaxCalculation_status_idx" ON "CompanyTaxCalculation"("status");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceClearance_seq_key" ON "FinanceClearance"("seq");

-- CreateIndex
CREATE INDEX "FinanceClearance_status_requestedAt_idx" ON "FinanceClearance"("status", "requestedAt");

-- CreateIndex
CREATE INDEX "FinanceClearance_departmentCode_status_idx" ON "FinanceClearance"("departmentCode", "status");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceClearance_sourceType_sourceId_key" ON "FinanceClearance"("sourceType", "sourceId");

-- CreateIndex
CREATE INDEX "FinanceClearanceEvent_clearanceId_createdAt_idx" ON "FinanceClearanceEvent"("clearanceId", "createdAt");

-- CreateIndex
CREATE INDEX "ElutionJob_startedAt_idx" ON "ElutionJob"("startedAt");

-- CreateIndex
CREATE INDEX "ElutionJob_responsibleEmployeeId_idx" ON "ElutionJob"("responsibleEmployeeId");

-- CreateIndex
CREATE INDEX "EmploymentContract_employeeId_version_idx" ON "EmploymentContract"("employeeId", "version");

-- CreateIndex
CREATE INDEX "HrDocument_externalContractId_idx" ON "HrDocument"("externalContractId");

-- AddForeignKey
ALTER TABLE "ExternalContract" ADD CONSTRAINT "ExternalContract_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalContractEvent" ADD CONSTRAINT "ExternalContractEvent_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "ExternalContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalContractEvent" ADD CONSTRAINT "ExternalContractEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrDocument" ADD CONSTRAINT "HrDocument_externalContractId_fkey" FOREIGN KEY ("externalContractId") REFERENCES "ExternalContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElutionJob" ADD CONSTRAINT "ElutionJob_responsibleEmployeeId_fkey" FOREIGN KEY ("responsibleEmployeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyTaxProfile" ADD CONSTRAINT "CompanyTaxProfile_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyTaxRule" ADD CONSTRAINT "CompanyTaxRule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyTaxCalculation" ADD CONSTRAINT "CompanyTaxCalculation_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "CompanyTaxRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyTaxCalculation" ADD CONSTRAINT "CompanyTaxCalculation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyTaxCalculation" ADD CONSTRAINT "CompanyTaxCalculation_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceClearance" ADD CONSTRAINT "FinanceClearance_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceClearance" ADD CONSTRAINT "FinanceClearance_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceClearanceEvent" ADD CONSTRAINT "FinanceClearanceEvent_clearanceId_fkey" FOREIGN KEY ("clearanceId") REFERENCES "FinanceClearance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinanceClearanceEvent" ADD CONSTRAINT "FinanceClearanceEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ElutionJob" ADD CONSTRAINT "ElutionJob_timestamp_order_check" CHECK ("endedAt" IS NULL OR "startedAt" IS NULL OR "endedAt" > "startedAt");
ALTER TABLE "ElutionJob" ADD CONSTRAINT "ElutionJob_total_hours_check" CHECK ("totalHours" IS NULL OR "totalHours" >= 0);
ALTER TABLE "ExternalContract" ADD CONSTRAINT "ExternalContract_date_order_check" CHECK ("endDate" IS NULL OR "endDate" >= "startDate");
ALTER TABLE "ExternalContract" ADD CONSTRAINT "ExternalContract_value_check" CHECK ("valueTzs" IS NULL OR "valueTzs" >= 0);
ALTER TABLE "CompanyTaxRule" ADD CONSTRAINT "CompanyTaxRule_date_order_check" CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom");
ALTER TABLE "CompanyTaxRule" ADD CONSTRAINT "CompanyTaxRule_rate_check" CHECK ("rate" >= 0 AND "rate" <= 1);
ALTER TABLE "CompanyTaxCalculation" ADD CONSTRAINT "CompanyTaxCalculation_date_order_check" CHECK ("periodEnd" >= "periodStart");
ALTER TABLE "CompanyTaxCalculation" ADD CONSTRAINT "CompanyTaxCalculation_amounts_check" CHECK ("baseAmount" >= 0 AND "deductions" >= 0 AND "taxableAmount" >= 0 AND "estimatedAmount" >= 0 AND "paidAmount" >= 0);
ALTER TABLE "CompanyTaxCalculation" ADD CONSTRAINT "CompanyTaxCalculation_rate_check" CHECK ("rate" >= 0 AND "rate" <= 1);
ALTER TABLE "FinanceClearance" ADD CONSTRAINT "FinanceClearance_amount_check" CHECK ("amount" >= 0);

UPDATE "Department" SET "name" = 'Gold Unit', "nameSw" = 'Kitengo cha Dhahabu' WHERE "code" = 'GOLD';
UPDATE "Position" SET "title" = 'Gold Unit Officer', "titleSw" = 'Afisa wa Kitengo cha Dhahabu' WHERE "title" = 'Gold Dealing Officer';
UPDATE "Role" SET "name" = 'Gold Unit Officer', "nameSw" = 'Afisa wa Kitengo cha Dhahabu' WHERE "key" = 'gold_dealing_officer';
UPDATE "User" SET "fullName" = 'Gold Unit Officer' WHERE "fullName" = 'Gold Dealing Officer';
UPDATE "Permission" SET "label" = REPLACE("label", 'Gold Dealing Unit', 'Gold Unit') WHERE "label" LIKE '%Gold Dealing Unit%';

INSERT INTO "Permission" ("id", "key", "module", "action", "label") VALUES
  ('perm_external_view', 'management.external_contracts.view', 'management', 'view', 'Management and HR — External contracts · View'),
  ('perm_external_create', 'management.external_contracts.create', 'management', 'create', 'Management and HR — External contracts · Create'),
  ('perm_external_edit', 'management.external_contracts.edit', 'management', 'edit', 'Management and HR — External contracts · Edit'),
  ('perm_external_archive', 'management.external_contracts.archive', 'management', 'archive', 'Management and HR — External contracts · Archive'),
  ('perm_external_documents', 'management.external_contracts.documents', 'management', 'documents', 'Management and HR — External contracts · Manage documents'),
  ('perm_clearance_view', 'finance.clearance.view', 'finance', 'view', 'Finance — Clearance · View'),
  ('perm_clearance_act', 'finance.clearance.act', 'finance', 'act', 'Finance — Clearance · Decide'),
  ('perm_tax_view', 'finance.tax.view', 'finance', 'view', 'Finance — Company tax · View'),
  ('perm_tax_create', 'finance.tax.create', 'finance', 'create', 'Finance — Company tax · Calculate'),
  ('perm_tax_assess', 'finance.tax.assess', 'finance', 'assess', 'Finance — Company tax · Record assessment or payment'),
  ('perm_tax_configure', 'finance.tax.configure', 'finance', 'configure', 'Finance — Company tax · Configure rules')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "Role" r CROSS JOIN "Permission" p
WHERE (r."key" IN ('super_admin', 'company_admin') AND p."key" IN (
  'management.external_contracts.view', 'management.external_contracts.create', 'management.external_contracts.edit',
  'management.external_contracts.archive', 'management.external_contracts.documents', 'finance.clearance.view',
  'finance.clearance.act', 'finance.tax.view', 'finance.tax.create', 'finance.tax.assess', 'finance.tax.configure'))
OR (r."key" IN ('management_officer', 'hr_officer') AND p."key" LIKE 'management.external_contracts.%')
OR (r."key" = 'finance_officer' AND p."key" IN ('finance.clearance.view', 'finance.clearance.act', 'finance.tax.view', 'finance.tax.create', 'finance.tax.assess'))
ON CONFLICT DO NOTHING;

INSERT INTO "CompanyTaxProfile" ("id", "jurisdiction", "configuration", "updatedAt") VALUES
  ('company', 'TANZANIA_MAINLAND', '{"missing":["legalName","tin","taxYearStartMonth","residence","vatRegistration","withholdingClasses","payrollHeadcount"]}'::jsonb, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

-- Official TRA/legislation defaults. Institution-specific eligibility must be configured before use.
ALTER TABLE "CompanyTaxRule" ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP;
INSERT INTO "CompanyTaxRule" ("id", "key", "taxType", "label", "effectiveFrom", "rate", "configuration", "sourceTitle", "sourceUrl", "notes") VALUES
  ('taxrule_cit_standard_20260701', 'cit_standard', 'CIT', 'Corporate income tax — standard rate', '2026-07-01', 0.30,
   '{"basis":"taxable_income","requiresConfiguredTaxYear":true}'::jsonb, 'The Income Tax Act', 'https://www.tra.go.tz/images/uploads/acts/The_Income_Tax_Act.pdf',
   'Apply to statutory taxable income after deductions, capital allowances, adjustments and allowable loss relief; not gross revenue.'),
  ('taxrule_vat_standard_20260701', 'vat_standard', 'VAT', 'VAT — standard rate', '2026-07-01', 0.18,
   '{"basis":"net_vat","requiresVatRegistration":true}'::jsonb, 'The Value Added Tax Act', 'https://www.tra.go.tz/images/uploads/acts/The_Value_Added_Tax_Act.pdf',
   'Net VAT is valid output tax less input tax plus adjustments. VAT-inclusive prices require price × rate / (100 + rate).'),
  ('taxrule_vat_special_20250901', 'vat_special_16', 'VAT', 'VAT — designated special 16% rate', '2025-09-01', 0.16,
   '{"requiresEligibilityNotice":true,"approvedElectronicPayment":true}'::jsonb, 'The Finance Act, 2025', 'https://www.tra.go.tz/images/uploads/acts/THE_FINANCE_ACT%2C_2025.pdf',
   'Disabled until the institution confirms designation and current TRA eligibility notice requirements.'),
  ('taxrule_wht_resident_services_20250701', 'wht_resident_services', 'WHT', 'Withholding — resident professional and independent services', '2025-07-01', 0.10,
   '{"final":false,"creditable":true}'::jsonb, 'The Finance Act, 2025', 'https://www.tra.go.tz/images/uploads/acts/THE_FINANCE_ACT%2C_2025.pdf',
   'Resident service withholding is generally non-final and creditable; confirm the supplier and supply classification.'),
  ('taxrule_wht_nonresident_services_20250701', 'wht_nonresident_services', 'WHT', 'Withholding — nonresident services', '2025-07-01', 0.15,
   '{"final":true,"creditable":false}'::jsonb, 'The Finance Act, 2025', 'https://www.tra.go.tz/images/uploads/acts/THE_FINANCE_ACT%2C_2025.pdf',
   'Applies to Tanzanian-source nonresident services; treaty relief must be verified before use.'),
  ('taxrule_sdl_20260701', 'sdl', 'SDL', 'Skills Development Levy', '2026-07-01', 0.035,
   '{"basis":"gross_monthly_emoluments","minimumEmployees":10}'::jsonb, 'Skills Development Levy (SDL)', 'https://www.tra.go.tz/page/skills-development-levy-sdl',
   'Separate from PAYE. Applies to employers with at least ten employees; verify headcount and liable emoluments.')
ON CONFLICT ("key", "effectiveFrom") DO NOTHING;
UPDATE "CompanyTaxRule" SET "isActive" = false WHERE "key" = 'vat_special_16';

-- Preserve historical approvals as already cleared; unapproved institutional money remains pending.
INSERT INTO "FinanceClearance" ("id", "sourceType", "sourceId", "departmentCode", "description", "amount", "status", "requestedById", "requestedAt", "decidedById", "decidedAt", "decisionNote", "createdAt", "updatedAt")
SELECT 'clr_' || md5('chemical_sale:' || s."id"), 'chemical_sale', s."id", 'CHEM', 'Chemical sale for ' || s."customerName", s."quantity" * s."unitPriceTzs",
  CASE WHEN f."status" = 'POSTED' THEN 'CLEARED'::"FinanceClearanceStatus" ELSE 'PENDING'::"FinanceClearanceStatus" END,
  s."createdById", s."createdAt", f."approvedById", f."approvedAt", 'Historical record backfilled without reposting', s."createdAt", s."createdAt"
FROM "ChemicalSale" s JOIN "FinanceSale" f ON f."sourceType" = 'chemical_sale' AND f."sourceId" = s."id"
ON CONFLICT ("sourceType", "sourceId") DO NOTHING;

INSERT INTO "FinanceClearance" ("id", "sourceType", "sourceId", "departmentCode", "description", "amount", "status", "requestedById", "requestedAt", "decidedById", "decidedAt", "decisionNote", "createdAt", "updatedAt")
SELECT 'clr_' || md5('gold_purchase:' || p."id"), 'gold_purchase', p."id", 'GOLD', 'Gold purchase ' || p."id", p."netPayable",
  CASE WHEN p."status" IN ('APPROVED', 'RECEIVED') THEN 'CLEARED'::"FinanceClearanceStatus" ELSE 'PENDING'::"FinanceClearanceStatus" END,
  p."createdById", p."createdAt", p."approvedById", p."approvedAt", 'Historical record backfilled without reposting', p."createdAt", p."createdAt"
FROM "GoldPurchase" p ON CONFLICT ("sourceType", "sourceId") DO NOTHING;

INSERT INTO "FinanceClearance" ("id", "sourceType", "sourceId", "departmentCode", "description", "amount", "status", "requestedById", "requestedAt", "decidedById", "decidedAt", "decisionNote", "createdAt", "updatedAt")
SELECT 'clr_' || md5('gold_sale:' || s."id"), 'gold_sale', s."id", 'GOLD', 'Gold sale to ' || s."buyerName", s."totalTzs",
  CASE WHEN s."status" = 'APPROVED' THEN 'CLEARED'::"FinanceClearanceStatus" ELSE 'PENDING'::"FinanceClearanceStatus" END,
  s."createdById", s."createdAt", s."approvedById", s."approvedAt", 'Historical record backfilled without reposting', s."createdAt", s."createdAt"
FROM "GoldSale" s ON CONFLICT ("sourceType", "sourceId") DO NOTHING;

INSERT INTO "FinanceClearance" ("id", "sourceType", "sourceId", "departmentCode", "description", "amount", "status", "requestedById", "requestedAt", "decidedById", "decidedAt", "decisionNote", "createdAt", "updatedAt")
SELECT 'clr_' || md5('supplier_invoice:' || i."id"), 'supplier_invoice', i."id", 'PMU', 'Supplier invoice ' || i."invoiceNumber", i."amount",
  CASE WHEN i."status" IN ('APPROVED', 'PAID') THEN 'CLEARED'::"FinanceClearanceStatus" ELSE 'PENDING'::"FinanceClearanceStatus" END,
  i."submittedById", i."createdAt", i."approvedById", i."approvedAt", 'Historical record backfilled without reposting', i."createdAt", i."createdAt"
FROM "SupplierInvoice" i ON CONFLICT ("sourceType", "sourceId") DO NOTHING;

INSERT INTO "FinanceClearance" ("id", "sourceType", "sourceId", "departmentCode", "description", "amount", "status", "requestedById", "requestedAt", "decidedById", "decidedAt", "decisionNote", "createdAt", "updatedAt")
SELECT 'clr_' || md5('finance_sale:' || s."id"), 'finance_sale', s."id", 'FIN', 'Sale to ' || s."customerName", s."total",
  CASE WHEN s."status" = 'POSTED' THEN 'CLEARED'::"FinanceClearanceStatus" ELSE 'PENDING'::"FinanceClearanceStatus" END,
  s."createdById", s."createdAt", s."approvedById", s."approvedAt", 'Finance approval is the clearance decision', s."createdAt", s."createdAt"
FROM "FinanceSale" s WHERE s."sourceType" IS NULL ON CONFLICT ("sourceType", "sourceId") DO NOTHING;

INSERT INTO "FinanceClearance" ("id", "sourceType", "sourceId", "departmentCode", "description", "amount", "status", "requestedById", "requestedAt", "decidedById", "decidedAt", "decisionNote", "createdAt", "updatedAt")
SELECT 'clr_' || md5('expense:' || e."id"), 'expense', e."id", 'FIN', 'Expense for ' || e."payee", e."amount",
  CASE WHEN e."status" IN ('APPROVED', 'PAID') THEN 'CLEARED'::"FinanceClearanceStatus" ELSE 'PENDING'::"FinanceClearanceStatus" END,
  e."createdById", e."createdAt", e."approvedById", e."approvedAt", 'Finance approval is the clearance decision', e."createdAt", e."createdAt"
FROM "Expense" e ON CONFLICT ("sourceType", "sourceId") DO NOTHING;

INSERT INTO "FinanceClearance" ("id", "sourceType", "sourceId", "departmentCode", "description", "amount", "status", "requestedById", "requestedAt", "decidedById", "decidedAt", "decisionNote", "createdAt", "updatedAt")
SELECT 'clr_' || md5('debt_transaction:' || d."id"), 'debt_transaction', d."id", 'FIN', 'Debt account transaction ' || d."id", d."amount",
  CASE WHEN d."status" = 'APPROVED' THEN 'CLEARED'::"FinanceClearanceStatus" ELSE 'PENDING'::"FinanceClearanceStatus" END,
  d."createdById", d."createdAt", d."decidedById", d."decidedAt", 'Finance approval is the clearance decision', d."createdAt", d."createdAt"
FROM "DebtTransaction" d ON CONFLICT ("sourceType", "sourceId") DO NOTHING;

INSERT INTO "FinanceClearance" ("id", "sourceType", "sourceId", "departmentCode", "description", "amount", "status", "requestedById", "requestedAt", "decidedById", "decidedAt", "decisionNote", "createdAt", "updatedAt")
SELECT 'clr_' || md5('salary_advance:' || a."id"), 'salary_advance', a."id", 'FIN', 'Salary advance ' || a."id", a."amount",
  CASE WHEN a."status" IN ('APPROVED', 'PAID', 'CLOSED') THEN 'CLEARED'::"FinanceClearanceStatus" ELSE 'PENDING'::"FinanceClearanceStatus" END,
  a."createdById", a."createdAt", a."decidedById", a."decidedAt", 'Finance approval is the clearance decision', a."createdAt", a."createdAt"
FROM "SalaryAdvance" a ON CONFLICT ("sourceType", "sourceId") DO NOTHING;

INSERT INTO "FinanceClearance" ("id", "sourceType", "sourceId", "departmentCode", "description", "amount", "status", "requestedById", "requestedAt", "decidedById", "decidedAt", "decisionNote", "createdAt", "updatedAt")
SELECT 'clr_' || md5('payroll_run:' || r."id"), 'payroll_run', r."id", 'FIN', 'Payroll ' || r."year" || '-' || r."month", COALESCE((SELECT SUM(i."netSalary") FROM "PayrollItem" i WHERE i."runId" = r."id"), 0),
  CASE WHEN r."status" IN ('APPROVED', 'POSTED') THEN 'CLEARED'::"FinanceClearanceStatus" ELSE 'PENDING'::"FinanceClearanceStatus" END,
  r."createdById", r."createdAt", r."approvedById", r."approvedAt", 'Finance approval is the clearance decision', r."createdAt", r."createdAt"
FROM "PayrollRun" r ON CONFLICT ("sourceType", "sourceId") DO NOTHING;

INSERT INTO "FinanceClearance" ("id", "sourceType", "sourceId", "departmentCode", "description", "amount", "status", "requestedById", "requestedAt", "decidedById", "decidedAt", "decisionNote", "createdAt", "updatedAt")
SELECT 'clr_' || md5('sale_payment:' || p."id"), 'sale_payment', p."id", 'FIN', 'Sale payment ' || p."id", p."amount", 'CLEARED'::"FinanceClearanceStatus",
  p."receivedById", p."createdAt", p."receivedById", p."createdAt", 'Historical receipt preserved without reposting', p."createdAt", p."createdAt"
FROM "SalePayment" p ON CONFLICT ("sourceType", "sourceId") DO NOTHING;

INSERT INTO "FinanceClearanceEvent" ("id", "clearanceId", "actorId", "action", "note", "createdAt")
SELECT 'cle_' || md5(c."id" || ':backfill'), c."id", COALESCE(c."decidedById", c."requestedById"),
  CASE WHEN c."status" = 'CLEARED' THEN 'CLEARED' WHEN c."status" = 'REJECTED' THEN 'REJECTED' ELSE 'REQUESTED' END,
  c."decisionNote", c."createdAt" FROM "FinanceClearance" c
ON CONFLICT DO NOTHING;

