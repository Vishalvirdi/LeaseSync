-- AlterEnum
ALTER TYPE "KeyDateSource" ADD VALUE 'LETTER';

-- AlterTable
ALTER TABLE "Tenancy" ADD COLUMN     "inboxToken" TEXT;

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "messageId" TEXT,
ADD COLUMN     "textDeletedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "Tenancy_inboxToken_key" ON "Tenancy"("inboxToken");

-- CreateIndex
CREATE UNIQUE INDEX "Document_tenancyId_messageId_key" ON "Document"("tenancyId", "messageId");

