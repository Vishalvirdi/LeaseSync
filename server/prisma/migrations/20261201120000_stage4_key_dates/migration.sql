-- Stage 4: key dates and the private calendar feed.

-- CreateEnum
CREATE TYPE "KeyDateKind" AS ENUM ('RENT_DUE', 'RENT_INCREASE_EARLIEST', 'NOTICE_BY', 'GAS_SAFETY', 'INSPECTION', 'OTHER');

-- CreateEnum
CREATE TYPE "KeyDateSource" AS ENUM ('MANUAL', 'RULE');

-- AlterTable
ALTER TABLE "Tenancy" ADD COLUMN "icsTokenHash" TEXT;

-- CreateTable
CREATE TABLE "KeyDate" (
    "id" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "kind" "KeyDateKind" NOT NULL,
    "date" DATE NOT NULL,
    "title" TEXT NOT NULL,
    "source" "KeyDateSource" NOT NULL DEFAULT 'MANUAL',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KeyDate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tenancy_icsTokenHash_key" ON "Tenancy"("icsTokenHash");

-- CreateIndex
CREATE INDEX "KeyDate_tenancyId_date_idx" ON "KeyDate"("tenancyId", "date");

-- AddForeignKey
ALTER TABLE "KeyDate" ADD CONSTRAINT "KeyDate_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
