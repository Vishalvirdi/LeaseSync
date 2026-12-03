-- AlterTable
ALTER TABLE "User" ADD COLUMN     "remind1Day" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "remind7Days" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "remindRentDay" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ReminderLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "dueOn" DATE NOT NULL,
    "remindOn" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReminderLog_userId_itemKey_dueOn_remindOn_key" ON "ReminderLog"("userId", "itemKey", "dueOn", "remindOn");

-- AddForeignKey
ALTER TABLE "ReminderLog" ADD CONSTRAINT "ReminderLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

