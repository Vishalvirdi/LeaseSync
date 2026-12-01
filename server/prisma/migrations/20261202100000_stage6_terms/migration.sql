-- Stage 6: key terms read from an agreement by the AI, waiting for review.

-- CreateEnum
CREATE TYPE "TermStatus" AS ENUM ('PENDING', 'CONFIRMED', 'SKIPPED');

-- AlterTable
ALTER TABLE "Document" ADD COLUMN "extractedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Term" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "editedValue" JSONB,
    "quote" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "status" "TermStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Term_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Term_documentId_key_key" ON "Term"("documentId", "key");

-- AddForeignKey
ALTER TABLE "Term" ADD CONSTRAINT "Term_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE CASCADE ON UPDATE CASCADE;
