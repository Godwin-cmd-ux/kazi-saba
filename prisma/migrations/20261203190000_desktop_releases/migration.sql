-- CreateTable
CREATE TABLE "DesktopRelease" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'stable',
    "platform" TEXT NOT NULL DEFAULT 'win32-x64',
    "fileName" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "notes" TEXT,
    "mandatory" BOOLEAN NOT NULL DEFAULT false,
    "downloadUrl" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DesktopRelease_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DesktopRelease_version_key" ON "DesktopRelease"("version");

-- CreateIndex
CREATE INDEX "DesktopRelease_platform_channel_publishedAt_idx" ON "DesktopRelease"("platform", "channel", "publishedAt");
