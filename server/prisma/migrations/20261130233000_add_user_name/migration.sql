-- AlterTable: users give their name at sign-up. Nullable so existing accounts stay valid.
ALTER TABLE "User" ADD COLUMN "name" TEXT;
