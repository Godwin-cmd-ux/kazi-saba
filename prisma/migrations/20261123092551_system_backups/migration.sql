-- CreateEnum
CREATE TYPE "BackupKind" AS ENUM ('AUTOMATIC', 'INDUCED');

-- CreateEnum
CREATE TYPE "BackupStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "BackupRecord" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "kind" "BackupKind" NOT NULL,
    "status" "BackupStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "schemaPath" TEXT,
    "seedPath" TEXT,
    "schemaUrl" TEXT,
    "seedUrl" TEXT,
    "schemaBytes" INTEGER,
    "seedBytes" INTEGER,
    "storage" TEXT NOT NULL DEFAULT 'LOCAL',
    "cloudError" TEXT,
    "error" TEXT,
    "triggeredById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BackupRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BackupRecord_seq_key" ON "BackupRecord"("seq");

-- CreateIndex
CREATE INDEX "BackupRecord_kind_startedAt_idx" ON "BackupRecord"("kind", "startedAt");

-- CreateIndex
CREATE INDEX "BackupRecord_status_idx" ON "BackupRecord"("status");

-- AddForeignKey
ALTER TABLE "BackupRecord" ADD CONSTRAINT "BackupRecord_triggeredById_fkey" FOREIGN KEY ("triggeredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
