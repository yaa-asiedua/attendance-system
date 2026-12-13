-- CreateEnum
CREATE TYPE "EmailKind" AS ENUM ('MORNING', 'CLOSING');

-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('SENDING', 'SENT', 'SAVED', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "EmailReport" (
    "id" TEXT NOT NULL,
    "kind" "EmailKind" NOT NULL,
    "unitId" TEXT NOT NULL,
    "workDate" DATE NOT NULL,
    "status" "EmailStatus" NOT NULL DEFAULT 'SENDING',
    "recipients" TEXT NOT NULL DEFAULT '',
    "subject" TEXT NOT NULL DEFAULT '',
    "html" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextAttemptAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "resentById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmailReport_workDate_idx" ON "EmailReport"("workDate");

-- CreateIndex
CREATE UNIQUE INDEX "EmailReport_kind_unitId_workDate_key" ON "EmailReport"("kind", "unitId", "workDate");

-- AddForeignKey
ALTER TABLE "EmailReport" ADD CONSTRAINT "EmailReport_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
