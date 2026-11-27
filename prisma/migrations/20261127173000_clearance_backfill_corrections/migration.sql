-- The initial enhancement migration predated the pending/rejected lifecycle rules.
-- Correct only its PENDING backfills; posted and cleared financial effects remain untouched.

UPDATE "FinanceClearance" c
SET "status" = 'REJECTED',
    "decidedById" = COALESCE(c."decidedById", f."approvedById", c."requestedById"),
    "decidedAt" = COALESCE(c."decidedAt", f."approvedAt", c."requestedAt"),
    "decisionNote" = COALESCE(c."decisionNote", f."rejectionNote", 'Historical rejected record preserved'),
    "updatedAt" = CURRENT_TIMESTAMP
FROM "FinanceSale" f
WHERE c."sourceType" = 'chemical_sale'
  AND c."sourceId" = f."sourceId"
  AND f."sourceType" = 'chemical_sale'
  AND f."status" = 'REJECTED'
  AND c."status" = 'PENDING';

UPDATE "FinanceClearance" c
SET "status" = 'REJECTED',
    "decidedById" = COALESCE(c."decidedById", p."approvedById", c."requestedById"),
    "decidedAt" = COALESCE(c."decidedAt", p."approvedAt", c."requestedAt"),
    "decisionNote" = COALESCE(c."decisionNote", p."rejectionNote", 'Historical rejected record preserved'),
    "updatedAt" = CURRENT_TIMESTAMP
FROM "GoldPurchase" p
WHERE c."sourceType" = 'gold_purchase' AND c."sourceId" = p."id"
  AND p."status" = 'REJECTED' AND c."status" = 'PENDING';

UPDATE "FinanceClearance" c
SET "status" = 'REJECTED',
    "decidedById" = COALESCE(c."decidedById", s."approvedById", c."requestedById"),
    "decidedAt" = COALESCE(c."decidedAt", s."approvedAt", c."requestedAt"),
    "decisionNote" = COALESCE(c."decisionNote", s."rejectionNote", 'Historical rejected record preserved'),
    "updatedAt" = CURRENT_TIMESTAMP
FROM "GoldSale" s
WHERE c."sourceType" = 'gold_sale' AND c."sourceId" = s."id"
  AND s."status" = 'REJECTED' AND c."status" = 'PENDING';

UPDATE "FinanceClearance" c
SET "status" = 'REJECTED',
    "decidedById" = COALESCE(c."decidedById", i."approvedById", c."requestedById"),
    "decidedAt" = COALESCE(c."decidedAt", i."approvedAt", c."requestedAt"),
    "decisionNote" = COALESCE(c."decisionNote", i."rejectionNote", 'Historical rejected record preserved'),
    "updatedAt" = CURRENT_TIMESTAMP
FROM "SupplierInvoice" i
WHERE c."sourceType" = 'supplier_invoice' AND c."sourceId" = i."id"
  AND i."status" = 'REJECTED' AND c."status" = 'PENDING';

UPDATE "FinanceClearance" c
SET "status" = 'REJECTED',
    "decidedById" = COALESCE(c."decidedById", s."approvedById", c."requestedById"),
    "decidedAt" = COALESCE(c."decidedAt", s."approvedAt", c."requestedAt"),
    "decisionNote" = COALESCE(c."decisionNote", s."rejectionNote", 'Historical rejected record preserved'),
    "updatedAt" = CURRENT_TIMESTAMP
FROM "FinanceSale" s
WHERE c."sourceType" = 'finance_sale' AND c."sourceId" = s."id"
  AND s."status" = 'REJECTED' AND c."status" = 'PENDING';

UPDATE "FinanceClearance" c
SET "status" = 'REJECTED',
    "decidedById" = COALESCE(c."decidedById", e."approvedById", c."requestedById"),
    "decidedAt" = COALESCE(c."decidedAt", e."approvedAt", c."requestedAt"),
    "decisionNote" = COALESCE(c."decisionNote", e."decisionNote", 'Historical rejected record preserved'),
    "updatedAt" = CURRENT_TIMESTAMP
FROM "Expense" e
WHERE c."sourceType" = 'expense' AND c."sourceId" = e."id"
  AND e."status" = 'REJECTED' AND c."status" = 'PENDING';

UPDATE "FinanceClearance" c
SET "status" = 'REJECTED',
    "decidedById" = COALESCE(c."decidedById", d."decidedById", c."requestedById"),
    "decidedAt" = COALESCE(c."decidedAt", d."decidedAt", c."requestedAt"),
    "decisionNote" = COALESCE(c."decisionNote", d."decisionNote", 'Historical rejected record preserved'),
    "updatedAt" = CURRENT_TIMESTAMP
FROM "DebtTransaction" d
WHERE c."sourceType" = 'debt_transaction' AND c."sourceId" = d."id"
  AND d."status" = 'REJECTED' AND c."status" = 'PENDING';

UPDATE "FinanceClearance" c
SET "status" = 'REJECTED',
    "decidedById" = COALESCE(c."decidedById", a."decidedById", c."requestedById"),
    "decidedAt" = COALESCE(c."decidedAt", a."decidedAt", c."requestedAt"),
    "decisionNote" = COALESCE(c."decisionNote", a."decisionNote", 'Historical rejected record preserved'),
    "updatedAt" = CURRENT_TIMESTAMP
FROM "SalaryAdvance" a
WHERE c."sourceType" = 'salary_advance' AND c."sourceId" = a."id"
  AND a."status" = 'REJECTED' AND c."status" = 'PENDING';

UPDATE "FinanceClearance" c
SET "status" = 'REJECTED',
    "decidedById" = COALESCE(c."decidedById", r."approvedById", c."requestedById"),
    "decidedAt" = COALESCE(c."decidedAt", r."approvedAt", c."requestedAt"),
    "decisionNote" = 'Draft payroll is not submitted; clearance will be requested on submission',
    "updatedAt" = CURRENT_TIMESTAMP
FROM "PayrollRun" r
WHERE c."sourceType" = 'payroll_run' AND c."sourceId" = r."id"
  AND r."status" = 'DRAFT' AND c."status" = 'PENDING';

INSERT INTO "FinanceClearanceEvent" ("id", "clearanceId", "actorId", "action", "note", "createdAt")
SELECT 'cle_' || md5(c."id" || ':rejected-backfill-correction'), c."id",
  COALESCE(c."decidedById", c."requestedById"), 'REJECTED', c."decisionNote", COALESCE(c."decidedAt", c."requestedAt", c."createdAt")
FROM "FinanceClearance" c
WHERE c."status" = 'REJECTED'
  AND NOT EXISTS (
    SELECT 1 FROM "FinanceClearanceEvent" e
    WHERE e."clearanceId" = c."id" AND e."action" = 'REJECTED'
  )
ON CONFLICT DO NOTHING;
