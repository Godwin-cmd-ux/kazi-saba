-- CreateEnum
CREATE TYPE "ChemicalUnit" AS ENUM ('KG', 'G', 'L', 'ML', 'UNIT');

-- CreateEnum
CREATE TYPE "ChemicalReceiptStatus" AS ENUM ('PENDING', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ChemicalIssueStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ChemicalSaleStatus" AS ENUM ('POSTED');

-- CreateEnum
CREATE TYPE "ChemicalAdjustmentType" AS ENUM ('POSITIVE', 'NEGATIVE');

-- CreateEnum
CREATE TYPE "ChemicalAdjustmentStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ChemicalMovementType" AS ENUM ('RECEIPT', 'ISSUE', 'SALE', 'ADJUSTMENT_POSITIVE', 'ADJUSTMENT_NEGATIVE');

-- CreateTable
CREATE TABLE "Chemical" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "casNumber" TEXT,
    "hazardClass" TEXT,
    "baseUnit" "ChemicalUnit" NOT NULL DEFAULT 'KG',
    "reorderLevel" DECIMAL(20,6),
    "gclaRegistration" TEXT,
    "gclaPermitExpiry" DATE,
    "sdsVersion" TEXT,
    "defaultLocationId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Chemical_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalBatch" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "chemicalId" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "supplierName" TEXT,
    "receivedAt" DATE NOT NULL,
    "expiryDate" DATE,
    "sdsVersion" TEXT,
    "unitCostTzs" DECIMAL(20,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChemicalBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalReceipt" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "receivedDate" DATE NOT NULL,
    "supplierName" TEXT NOT NULL,
    "deliveryNoteRef" TEXT,
    "status" "ChemicalReceiptStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "postedById" TEXT,
    "postedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChemicalReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalReceiptLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "chemicalId" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "expiryDate" DATE,
    "sdsVersion" TEXT,
    "unitCostTzs" DECIMAL(20,2),
    "batchId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChemicalReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalIssue" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "issueDate" DATE NOT NULL,
    "requestedFor" TEXT NOT NULL,
    "purpose" TEXT,
    "status" "ChemicalIssueStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChemicalIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalIssueLine" (
    "id" TEXT NOT NULL,
    "issueId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChemicalIssueLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalSale" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "saleDate" DATE NOT NULL,
    "customerName" TEXT NOT NULL,
    "customerContact" TEXT,
    "batchId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "unitPriceTzs" DECIMAL(20,2) NOT NULL,
    "status" "ChemicalSaleStatus" NOT NULL DEFAULT 'POSTED',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChemicalSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalAdjustment" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "adjustmentDate" DATE NOT NULL,
    "batchId" TEXT NOT NULL,
    "type" "ChemicalAdjustmentType" NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ChemicalAdjustmentStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChemicalAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChemicalMovement" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "type" "ChemicalMovementType" NOT NULL,
    "chemicalId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "quantity" DECIMAL(20,6) NOT NULL,
    "balanceAfter" DECIMAL(20,6) NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChemicalMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Chemical_seq_key" ON "Chemical"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "Chemical_code_key" ON "Chemical"("code");

-- CreateIndex
CREATE INDEX "Chemical_name_idx" ON "Chemical"("name");

-- CreateIndex
CREATE INDEX "Chemical_isActive_idx" ON "Chemical"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalBatch_seq_key" ON "ChemicalBatch"("seq");

-- CreateIndex
CREATE INDEX "ChemicalBatch_locationId_idx" ON "ChemicalBatch"("locationId");

-- CreateIndex
CREATE INDEX "ChemicalBatch_expiryDate_idx" ON "ChemicalBatch"("expiryDate");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalBatch_chemicalId_batchNumber_key" ON "ChemicalBatch"("chemicalId", "batchNumber");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalReceipt_seq_key" ON "ChemicalReceipt"("seq");

-- CreateIndex
CREATE INDEX "ChemicalReceipt_status_idx" ON "ChemicalReceipt"("status");

-- CreateIndex
CREATE INDEX "ChemicalReceipt_receivedDate_idx" ON "ChemicalReceipt"("receivedDate");

-- CreateIndex
CREATE INDEX "ChemicalReceiptLine_receiptId_idx" ON "ChemicalReceiptLine"("receiptId");

-- CreateIndex
CREATE INDEX "ChemicalReceiptLine_chemicalId_idx" ON "ChemicalReceiptLine"("chemicalId");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalIssue_seq_key" ON "ChemicalIssue"("seq");

-- CreateIndex
CREATE INDEX "ChemicalIssue_status_idx" ON "ChemicalIssue"("status");

-- CreateIndex
CREATE INDEX "ChemicalIssue_issueDate_idx" ON "ChemicalIssue"("issueDate");

-- CreateIndex
CREATE INDEX "ChemicalIssueLine_issueId_idx" ON "ChemicalIssueLine"("issueId");

-- CreateIndex
CREATE INDEX "ChemicalIssueLine_batchId_idx" ON "ChemicalIssueLine"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalSale_seq_key" ON "ChemicalSale"("seq");

-- CreateIndex
CREATE INDEX "ChemicalSale_saleDate_idx" ON "ChemicalSale"("saleDate");

-- CreateIndex
CREATE INDEX "ChemicalSale_batchId_idx" ON "ChemicalSale"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalAdjustment_seq_key" ON "ChemicalAdjustment"("seq");

-- CreateIndex
CREATE INDEX "ChemicalAdjustment_status_idx" ON "ChemicalAdjustment"("status");

-- CreateIndex
CREATE INDEX "ChemicalAdjustment_batchId_idx" ON "ChemicalAdjustment"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "ChemicalMovement_seq_key" ON "ChemicalMovement"("seq");

-- CreateIndex
CREATE INDEX "ChemicalMovement_chemicalId_createdAt_idx" ON "ChemicalMovement"("chemicalId", "createdAt");

-- CreateIndex
CREATE INDEX "ChemicalMovement_batchId_createdAt_idx" ON "ChemicalMovement"("batchId", "createdAt");

-- CreateIndex
CREATE INDEX "ChemicalMovement_type_idx" ON "ChemicalMovement"("type");

-- AddForeignKey
ALTER TABLE "Chemical" ADD CONSTRAINT "Chemical_defaultLocationId_fkey" FOREIGN KEY ("defaultLocationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Chemical" ADD CONSTRAINT "Chemical_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalBatch" ADD CONSTRAINT "ChemicalBatch_chemicalId_fkey" FOREIGN KEY ("chemicalId") REFERENCES "Chemical"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalBatch" ADD CONSTRAINT "ChemicalBatch_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalReceipt" ADD CONSTRAINT "ChemicalReceipt_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalReceipt" ADD CONSTRAINT "ChemicalReceipt_postedById_fkey" FOREIGN KEY ("postedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalReceiptLine" ADD CONSTRAINT "ChemicalReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "ChemicalReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalReceiptLine" ADD CONSTRAINT "ChemicalReceiptLine_chemicalId_fkey" FOREIGN KEY ("chemicalId") REFERENCES "Chemical"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalReceiptLine" ADD CONSTRAINT "ChemicalReceiptLine_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalReceiptLine" ADD CONSTRAINT "ChemicalReceiptLine_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ChemicalBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalIssue" ADD CONSTRAINT "ChemicalIssue_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalIssue" ADD CONSTRAINT "ChemicalIssue_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalIssueLine" ADD CONSTRAINT "ChemicalIssueLine_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "ChemicalIssue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalIssueLine" ADD CONSTRAINT "ChemicalIssueLine_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ChemicalBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalSale" ADD CONSTRAINT "ChemicalSale_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ChemicalBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalSale" ADD CONSTRAINT "ChemicalSale_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalAdjustment" ADD CONSTRAINT "ChemicalAdjustment_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ChemicalBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalAdjustment" ADD CONSTRAINT "ChemicalAdjustment_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalAdjustment" ADD CONSTRAINT "ChemicalAdjustment_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalMovement" ADD CONSTRAINT "ChemicalMovement_chemicalId_fkey" FOREIGN KEY ("chemicalId") REFERENCES "Chemical"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalMovement" ADD CONSTRAINT "ChemicalMovement_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ChemicalBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChemicalMovement" ADD CONSTRAINT "ChemicalMovement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
