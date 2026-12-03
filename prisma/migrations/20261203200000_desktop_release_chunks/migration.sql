-- CreateTable
CREATE TABLE "DesktopReleaseAsset" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "chunk" INTEGER NOT NULL,
    "bytes" BYTEA NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DesktopReleaseAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DesktopReleaseAsset_version_chunk_key" ON "DesktopReleaseAsset"("version", "chunk");

-- CreateIndex
CREATE INDEX "DesktopReleaseAsset_version_idx" ON "DesktopReleaseAsset"("version");

-- AddForeignKey
ALTER TABLE "DesktopReleaseAsset" ADD CONSTRAINT "DesktopReleaseAsset_version_fkey" FOREIGN KEY ("version") REFERENCES "DesktopRelease"("version") ON DELETE CASCADE ON UPDATE CASCADE;
