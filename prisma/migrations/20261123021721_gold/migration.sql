-- CreateEnum
CREATE TYPE "GoldSellerType" AS ENUM ('INDIVIDUAL', 'COMPANY');

-- CreateEnum
CREATE TYPE "GoldIdType" AS ENUM ('NIDA', 'PASSPORT', 'DRIVER_LICENCE', 'TIN', 'LICENCE');

-- CreateEnum
CREATE TYPE "GoldKycRisk" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "GoldKycStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "GoldPurchaseStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED', 'RECEIVED');

-- CreateEnum
CREATE TYPE "GoldSaleStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "GoldTransferStatus" AS ENUM ('IN_TRANSIT', 'RECEIVED');

-- CreateEnum
CREATE TYPE "GoldMovementType" AS ENUM ('RECEIPT', 'SALE', 'TRANSFER_OUT', 'TRANSFER_IN');

-- CreateEnum
CREATE TYPE "GoldLotStatus" AS ENUM ('AVAILABLE', 'DEPLETED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "LedgerCategory" ADD VALUE 'GOLD_PURCHASE';
ALTER TYPE "LedgerCategory" ADD VALUE 'GOLD_SALE';

-- CreateTable
CREATE TABLE "SellerKyc" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "legalName" TEXT NOT NULL,
    "sellerType" "GoldSellerType" NOT NULL DEFAULT 'INDIVIDUAL',
    "idType" "GoldIdType" NOT NULL,
    "idNumber" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "address" TEXT NOT NULL,
    "beneficialOwner" TEXT,
    "licenceRef" TEXT,
    "sourceNotes" TEXT,
    "riskRating" "GoldKycRisk" NOT NULL DEFAULT 'MEDIUM',
    "pepStatus" BOOLEAN NOT NULL DEFAULT false,
    "sanctionsChecked" BOOLEAN NOT NULL DEFAULT false,
    "status" "GoldKycStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SellerKyc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoldPurchase" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "purchaseDate" DATE NOT NULL,
    "kycId" TEXT NOT NULL,
    "grossWeight" DECIMAL(20,4) NOT NULL,
    "purity" DECIMAL(8,5) NOT NULL,
    "fineWeight" DECIMAL(20,4) NOT NULL,
    "unitPriceTzs" DECIMAL(20,2) NOT NULL,
    "grossValue" DECIMAL(20,2) NOT NULL,
    "deductions" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "netPayable" DECIMAL(20,2) NOT NULL,
    "paymentMethod" "FinancePaymentMethod" NOT NULL,
    "paymentReference" TEXT,
    "status" "GoldPurchaseStatus" NOT NULL DEFAULT 'SUBMITTED',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionNote" TEXT,
    "custodyLocationId" TEXT,
    "receivedById" TEXT,
    "receivedAt" TIMESTAMP(3),
    "custodyNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoldPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoldLot" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "grossWeight" DECIMAL(20,4) NOT NULL,
    "fineWeight" DECIMAL(20,4) NOT NULL,
    "purity" DECIMAL(8,5) NOT NULL,
    "receivedAt" DATE NOT NULL,
    "status" "GoldLotStatus" NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoldLot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoldSale" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "saleDate" DATE NOT NULL,
    "buyerName" TEXT NOT NULL,
    "buyerContact" TEXT,
    "locationId" TEXT NOT NULL,
    "grossWeight" DECIMAL(20,4) NOT NULL,
    "purity" DECIMAL(8,5) NOT NULL,
    "fineWeight" DECIMAL(20,4) NOT NULL,
    "unitPriceTzs" DECIMAL(20,2) NOT NULL,
    "totalTzs" DECIMAL(20,2) NOT NULL,
    "paymentMethod" "FinancePaymentMethod" NOT NULL,
    "paymentReference" TEXT,
    "status" "GoldSaleStatus" NOT NULL DEFAULT 'SUBMITTED',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoldSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoldTransfer" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "transferDate" DATE NOT NULL,
    "fromLocationId" TEXT NOT NULL,
    "toLocationId" TEXT NOT NULL,
    "grossWeight" DECIMAL(20,4) NOT NULL,
    "purity" DECIMAL(8,5) NOT NULL,
    "fineWeight" DECIMAL(20,4) NOT NULL,
    "status" "GoldTransferStatus" NOT NULL DEFAULT 'IN_TRANSIT',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "receivedById" TEXT,
    "receivedAt" TIMESTAMP(3),
    "receiveNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoldTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoldMovement" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "movedAt" DATE NOT NULL,
    "type" "GoldMovementType" NOT NULL,
    "locationId" TEXT NOT NULL,
    "lotId" TEXT,
    "purchaseId" TEXT,
    "saleId" TEXT,
    "transferId" TEXT,
    "grossWeight" DECIMAL(20,4) NOT NULL,
    "fineWeight" DECIMAL(20,4) NOT NULL,
    "purity" DECIMAL(8,5) NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoldMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SellerKyc_seq_key" ON "SellerKyc"("seq");

-- CreateIndex
CREATE INDEX "SellerKyc_status_idx" ON "SellerKyc"("status");

-- CreateIndex
CREATE INDEX "SellerKyc_legalName_idx" ON "SellerKyc"("legalName");

-- CreateIndex
CREATE UNIQUE INDEX "SellerKyc_idType_idNumber_key" ON "SellerKyc"("idType", "idNumber");

-- CreateIndex
CREATE UNIQUE INDEX "GoldPurchase_seq_key" ON "GoldPurchase"("seq");

-- CreateIndex
CREATE INDEX "GoldPurchase_status_purchaseDate_idx" ON "GoldPurchase"("status", "purchaseDate");

-- CreateIndex
CREATE INDEX "GoldPurchase_kycId_idx" ON "GoldPurchase"("kycId");

-- CreateIndex
CREATE INDEX "GoldPurchase_custodyLocationId_idx" ON "GoldPurchase"("custodyLocationId");

-- CreateIndex
CREATE UNIQUE INDEX "GoldLot_seq_key" ON "GoldLot"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "GoldLot_purchaseId_key" ON "GoldLot"("purchaseId");

-- CreateIndex
CREATE INDEX "GoldLot_locationId_idx" ON "GoldLot"("locationId");

-- CreateIndex
CREATE INDEX "GoldLot_status_idx" ON "GoldLot"("status");

-- CreateIndex
CREATE UNIQUE INDEX "GoldSale_seq_key" ON "GoldSale"("seq");

-- CreateIndex
CREATE INDEX "GoldSale_status_saleDate_idx" ON "GoldSale"("status", "saleDate");

-- CreateIndex
CREATE INDEX "GoldSale_locationId_idx" ON "GoldSale"("locationId");

-- CreateIndex
CREATE UNIQUE INDEX "GoldTransfer_seq_key" ON "GoldTransfer"("seq");

-- CreateIndex
CREATE INDEX "GoldTransfer_status_transferDate_idx" ON "GoldTransfer"("status", "transferDate");

-- CreateIndex
CREATE INDEX "GoldTransfer_fromLocationId_idx" ON "GoldTransfer"("fromLocationId");

-- CreateIndex
CREATE INDEX "GoldTransfer_toLocationId_idx" ON "GoldTransfer"("toLocationId");

-- CreateIndex
CREATE UNIQUE INDEX "GoldMovement_seq_key" ON "GoldMovement"("seq");

-- CreateIndex
CREATE INDEX "GoldMovement_locationId_idx" ON "GoldMovement"("locationId");

-- CreateIndex
CREATE INDEX "GoldMovement_type_idx" ON "GoldMovement"("type");

-- CreateIndex
CREATE INDEX "GoldMovement_movedAt_idx" ON "GoldMovement"("movedAt");

-- AddForeignKey
ALTER TABLE "SellerKyc" ADD CONSTRAINT "SellerKyc_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SellerKyc" ADD CONSTRAINT "SellerKyc_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldPurchase" ADD CONSTRAINT "GoldPurchase_kycId_fkey" FOREIGN KEY ("kycId") REFERENCES "SellerKyc"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldPurchase" ADD CONSTRAINT "GoldPurchase_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldPurchase" ADD CONSTRAINT "GoldPurchase_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldPurchase" ADD CONSTRAINT "GoldPurchase_custodyLocationId_fkey" FOREIGN KEY ("custodyLocationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldPurchase" ADD CONSTRAINT "GoldPurchase_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldLot" ADD CONSTRAINT "GoldLot_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "GoldPurchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldLot" ADD CONSTRAINT "GoldLot_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldSale" ADD CONSTRAINT "GoldSale_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldSale" ADD CONSTRAINT "GoldSale_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldSale" ADD CONSTRAINT "GoldSale_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldTransfer" ADD CONSTRAINT "GoldTransfer_fromLocationId_fkey" FOREIGN KEY ("fromLocationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldTransfer" ADD CONSTRAINT "GoldTransfer_toLocationId_fkey" FOREIGN KEY ("toLocationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldTransfer" ADD CONSTRAINT "GoldTransfer_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldTransfer" ADD CONSTRAINT "GoldTransfer_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldMovement" ADD CONSTRAINT "GoldMovement_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldMovement" ADD CONSTRAINT "GoldMovement_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "GoldLot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldMovement" ADD CONSTRAINT "GoldMovement_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "GoldPurchase"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldMovement" ADD CONSTRAINT "GoldMovement_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "GoldSale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldMovement" ADD CONSTRAINT "GoldMovement_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "GoldTransfer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoldMovement" ADD CONSTRAINT "GoldMovement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
