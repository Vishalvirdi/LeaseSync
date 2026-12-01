-- AlterTable: optional postcode given at sign-up. Never a full address.
ALTER TABLE "User" ADD COLUMN "postcode" TEXT;
