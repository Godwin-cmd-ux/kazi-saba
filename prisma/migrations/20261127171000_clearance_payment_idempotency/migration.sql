-- New chemical sales and external contracts await Finance clearance; historical posted records remain unchanged.
ALTER TABLE "ChemicalSale" ALTER COLUMN "status" SET DEFAULT 'SUBMITTED';
ALTER TABLE "ExternalContract" ALTER COLUMN "status" SET DEFAULT 'DRAFT';

-- CreateEnum
CREATE TYPE "SalePaymentStatus" AS ENUM ('PENDING', 'POSTED', 'REJECTED');

-- AlterTable
ALTER TABLE "SalePayment" ADD COLUMN "status" "SalePaymentStatus" NOT NULL DEFAULT 'POSTED';
ALTER TABLE "SalePayment" ADD COLUMN "idempotencyKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "SalePayment_idempotencyKey_key" ON "SalePayment"("idempotencyKey");
CREATE INDEX "SalePayment_status_idx" ON "SalePayment"("status");

-- Preserve historical receipts as already cleared and request clearance only for outstanding sources.
INSERT INTO "FinanceClearance" ("id", "sourceType", "sourceId", "departmentCode", "description", "amount", "status", "requestedById", "requestedAt", "decidedById", "decidedAt", "decisionNote", "createdAt", "updatedAt")
SELECT 'clr_' || md5('sale_payment:' || p."id"), 'sale_payment', p."id", 'FIN', 'Sale payment ' || p."id", p."amount",
  CASE WHEN p."status" = 'POSTED' THEN 'CLEARED'::"FinanceClearanceStatus" WHEN p."status" = 'REJECTED' THEN 'REJECTED'::"FinanceClearanceStatus" ELSE 'PENDING'::"FinanceClearanceStatus" END,
  p."receivedById", p."createdAt",
  CASE WHEN p."status" = 'POSTED' THEN p."receivedById" ELSE NULL END,
  CASE WHEN p."status" = 'POSTED' THEN p."createdAt" ELSE NULL END,
  CASE WHEN p."status" = 'POSTED' THEN 'Historical receipt preserved without reposting' ELSE NULL END,
  p."createdAt", p."createdAt"
FROM "SalePayment" p
ON CONFLICT ("sourceType", "sourceId") DO NOTHING;

INSERT INTO "FinanceClearance" ("id", "sourceType", "sourceId", "departmentCode", "description", "amount", "status", "requestedById", "requestedAt", "decidedById", "decidedAt", "decisionNote", "createdAt", "updatedAt")
SELECT 'clr_' || md5('purchase_order:' || o."id"), 'purchase_order', o."id", 'PMU', 'Purchase order ' || o."id", o."total",
  CASE WHEN o."status" = 'APPROVED' THEN 'CLEARED'::"FinanceClearanceStatus" WHEN o."status" = 'REJECTED' THEN 'REJECTED'::"FinanceClearanceStatus" ELSE 'PENDING'::"FinanceClearanceStatus" END,
  o."createdById", o."createdAt",
  CASE WHEN o."status" <> 'SUBMITTED' THEN o."approvedById" ELSE NULL END,
  CASE WHEN o."status" <> 'SUBMITTED' THEN o."approvedAt" ELSE NULL END,
  'Historical record backfilled without reposting', o."createdAt", o."createdAt"
FROM "PurchaseOrder" o WHERE o."status" IN ('SUBMITTED', 'APPROVED', 'REJECTED')
ON CONFLICT ("sourceType", "sourceId") DO NOTHING;

INSERT INTO "FinanceClearance" ("id", "sourceType", "sourceId", "departmentCode", "description", "amount", "status", "requestedById", "requestedAt", "decidedById", "decidedAt", "decisionNote", "createdAt", "updatedAt")
SELECT 'clr_' || md5('external_contract:' || c."id"), 'external_contract', c."id", 'MGMT', 'External contract ' || c."reference" || ' — ' || c."externalParty", c."valueTzs",
  CASE WHEN c."status" = 'DRAFT' THEN 'PENDING'::"FinanceClearanceStatus" ELSE 'CLEARED'::"FinanceClearanceStatus" END,
  c."createdById", c."createdAt",
  CASE WHEN c."status" <> 'DRAFT' THEN c."createdById" ELSE NULL END,
  CASE WHEN c."status" <> 'DRAFT' THEN c."createdAt" ELSE NULL END,
  'Historical contract grandfathered without reposting', c."createdAt", c."createdAt"
FROM "ExternalContract" c
WHERE c."status" IN ('DRAFT', 'ACTIVE', 'COMPLETED', 'TERMINATED') AND c."valueTzs" > 0
ON CONFLICT ("sourceType", "sourceId") DO NOTHING;

INSERT INTO "FinanceClearanceEvent" ("id", "clearanceId", "actorId", "action", "note", "createdAt")
SELECT 'cle_' || md5(c."id" || ':status-backfill'), c."id", COALESCE(c."decidedById", c."requestedById"),
  CASE WHEN c."status" = 'CLEARED' THEN 'CLEARED' WHEN c."status" = 'REJECTED' THEN 'REJECTED' ELSE 'REQUESTED' END,
  'Historical record backfilled without reposting', c."createdAt"
FROM "FinanceClearance" c
WHERE c."sourceType" IN ('sale_payment', 'purchase_order', 'external_contract')
  AND NOT EXISTS (SELECT 1 FROM "FinanceClearanceEvent" e WHERE e."clearanceId" = c."id")
ON CONFLICT DO NOTHING;
