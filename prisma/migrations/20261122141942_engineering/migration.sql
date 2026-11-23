-- CreateEnum
CREATE TYPE "MachineCategory" AS ENUM ('ELUTION_PLANT', 'CRUSHER', 'MILL', 'CONCENTRATOR', 'GENERATOR', 'VEHICLE', 'OTHER');

-- CreateEnum
CREATE TYPE "MachineStatus" AS ENUM ('OPERATIONAL', 'UNDER_MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED');

-- CreateEnum
CREATE TYPE "ElutionStatus" AS ENUM ('ESTIMATED', 'VERIFIED');

-- CreateEnum
CREATE TYPE "ShiftType" AS ENUM ('DAY', 'NIGHT');

-- CreateEnum
CREATE TYPE "SafetyInspectionType" AS ENUM ('ROUTINE', 'HAZARD', 'INCIDENT');

-- CreateEnum
CREATE TYPE "SafetyRiskLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "SafetyInspectionStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'CLOSED');

-- CreateEnum
CREATE TYPE "MaintenancePriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "MaintenanceStatus" AS ENUM ('REQUESTED', 'APPROVED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "Machine" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "MachineCategory" NOT NULL,
    "location" TEXT,
    "status" "MachineStatus" NOT NULL DEFAULT 'OPERATIONAL',
    "commissionedAt" DATE,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Machine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ElutionJob" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "jobDate" DATE NOT NULL,
    "customerName" TEXT NOT NULL,
    "customerContact" TEXT,
    "machineId" TEXT NOT NULL,
    "estimatedProduct" DECIMAL(12,3) NOT NULL,
    "actualVerifiedOutput" DECIMAL(12,3),
    "status" "ElutionStatus" NOT NULL DEFAULT 'ESTIMATED',
    "verificationNote" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ElutionJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionReport" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "reportDate" DATE NOT NULL,
    "shift" "ShiftType" NOT NULL,
    "machineId" TEXT,
    "tonsMilled" DECIMAL(10,2) NOT NULL,
    "headGrade" DECIMAL(8,2) NOT NULL,
    "recoveryPct" DECIMAL(5,1) NOT NULL,
    "goldProduced" DECIMAL(12,3) NOT NULL,
    "tailingsGrade" DECIMAL(8,2),
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductionReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SafetyInspection" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "inspectionDate" DATE NOT NULL,
    "machineId" TEXT,
    "area" TEXT NOT NULL,
    "inspectionType" "SafetyInspectionType" NOT NULL DEFAULT 'ROUTINE',
    "riskLevel" "SafetyRiskLevel" NOT NULL DEFAULT 'LOW',
    "findings" TEXT NOT NULL,
    "correctiveAction" TEXT,
    "status" "SafetyInspectionStatus" NOT NULL DEFAULT 'OPEN',
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SafetyInspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceWorkOrder" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "machineId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "priority" "MaintenancePriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "MaintenanceStatus" NOT NULL DEFAULT 'REQUESTED',
    "requestedById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "resolution" TEXT,
    "costTzs" DECIMAL(14,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MaintenanceWorkOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Machine_seq_key" ON "Machine"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "Machine_code_key" ON "Machine"("code");

-- CreateIndex
CREATE INDEX "Machine_status_idx" ON "Machine"("status");

-- CreateIndex
CREATE INDEX "Machine_category_idx" ON "Machine"("category");

-- CreateIndex
CREATE INDEX "Machine_name_idx" ON "Machine"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ElutionJob_seq_key" ON "ElutionJob"("seq");

-- CreateIndex
CREATE INDEX "ElutionJob_jobDate_idx" ON "ElutionJob"("jobDate");

-- CreateIndex
CREATE INDEX "ElutionJob_machineId_idx" ON "ElutionJob"("machineId");

-- CreateIndex
CREATE INDEX "ElutionJob_status_idx" ON "ElutionJob"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionReport_seq_key" ON "ProductionReport"("seq");

-- CreateIndex
CREATE INDEX "ProductionReport_reportDate_idx" ON "ProductionReport"("reportDate");

-- CreateIndex
CREATE INDEX "ProductionReport_machineId_idx" ON "ProductionReport"("machineId");

-- CreateIndex
CREATE UNIQUE INDEX "SafetyInspection_seq_key" ON "SafetyInspection"("seq");

-- CreateIndex
CREATE INDEX "SafetyInspection_inspectionDate_idx" ON "SafetyInspection"("inspectionDate");

-- CreateIndex
CREATE INDEX "SafetyInspection_status_idx" ON "SafetyInspection"("status");

-- CreateIndex
CREATE INDEX "SafetyInspection_machineId_idx" ON "SafetyInspection"("machineId");

-- CreateIndex
CREATE UNIQUE INDEX "MaintenanceWorkOrder_seq_key" ON "MaintenanceWorkOrder"("seq");

-- CreateIndex
CREATE INDEX "MaintenanceWorkOrder_machineId_idx" ON "MaintenanceWorkOrder"("machineId");

-- CreateIndex
CREATE INDEX "MaintenanceWorkOrder_status_idx" ON "MaintenanceWorkOrder"("status");

-- CreateIndex
CREATE INDEX "MaintenanceWorkOrder_priority_idx" ON "MaintenanceWorkOrder"("priority");

-- AddForeignKey
ALTER TABLE "Machine" ADD CONSTRAINT "Machine_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElutionJob" ADD CONSTRAINT "ElutionJob_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElutionJob" ADD CONSTRAINT "ElutionJob_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ElutionJob" ADD CONSTRAINT "ElutionJob_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionReport" ADD CONSTRAINT "ProductionReport_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionReport" ADD CONSTRAINT "ProductionReport_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafetyInspection" ADD CONSTRAINT "SafetyInspection_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafetyInspection" ADD CONSTRAINT "SafetyInspection_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SafetyInspection" ADD CONSTRAINT "SafetyInspection_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceWorkOrder" ADD CONSTRAINT "MaintenanceWorkOrder_machineId_fkey" FOREIGN KEY ("machineId") REFERENCES "Machine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceWorkOrder" ADD CONSTRAINT "MaintenanceWorkOrder_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceWorkOrder" ADD CONSTRAINT "MaintenanceWorkOrder_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
