-- CreateEnum
CREATE TYPE "SubscriptionAuditAction" AS ENUM ('PLAN_CHANGED', 'STATUS_CHANGED');

-- CreateTable
CREATE TABLE "SubscriptionAuditLog" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "action" "SubscriptionAuditAction" NOT NULL,
    "previousPlan" "SubscriptionPlan" NOT NULL,
    "newPlan" "SubscriptionPlan" NOT NULL,
    "previousStatus" "SubscriptionStatus" NOT NULL,
    "newStatus" "SubscriptionStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SubscriptionAuditLog_organizationId_createdAt_idx" ON "SubscriptionAuditLog"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "SubscriptionAuditLog_actorUserId_idx" ON "SubscriptionAuditLog"("actorUserId");

-- AddForeignKey
ALTER TABLE "SubscriptionAuditLog" ADD CONSTRAINT "SubscriptionAuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionAuditLog" ADD CONSTRAINT "SubscriptionAuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
