-- Stage 7: rule results (dates and flags) and the last rent increase.

-- AlterTable
ALTER TABLE "Tenancy" ADD COLUMN "lastRentIncrease" DATE;

-- AlterTable
ALTER TABLE "KeyDate" ADD COLUMN "note" TEXT,
ADD COLUMN "sourceUrl" TEXT;

-- CreateTable
CREATE TABLE "Flag" (
    "id" TEXT NOT NULL,
    "tenancyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "quote" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "documentId" TEXT,
    "sourceName" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Flag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Flag_tenancyId_idx" ON "Flag"("tenancyId");

-- AddForeignKey
ALTER TABLE "Flag" ADD CONSTRAINT "Flag_tenancyId_fkey" FOREIGN KEY ("tenancyId") REFERENCES "Tenancy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
