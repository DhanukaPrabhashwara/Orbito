
import { prisma } from "@/lib/prisma";

// Synchronize an expired paid subscription with PostgreSQL.
//
// This function must be called server-side.
// It uses the organization row lock to coordinate with
// renewal, plan changes, cancellation, and resource creation.
//
// Returns the latest subscription record, or null if missing.
export async function syncExpiredSubscription(
  organizationId: string
) {
  return prisma.$transaction(async (tx) => {
    // Acquire the shared organization lock first.
    const organizations = await tx.$queryRaw<
      { id: string }[]
    >`
      SELECT "id"
      FROM "Organization"
      WHERE "id" = ${organizationId}
      FOR UPDATE
    `;

    if (organizations.length === 0) {
      return null;
    }

    // Read the subscription AFTER acquiring the lock.
    const subscription =
      await tx.organizationSubscription.findUnique({
        where: {
          organizationId,
        },
      });

    if (!subscription) {
      return null;
    }

    // FREE subscriptions never expire.
    if (subscription.plan === "FREE") {
      return subscription;
    }

    // Only transition ACTIVE subscriptions to EXPIRED.
    // CANCELED subscriptions retain their explicit status.
    if (subscription.status !== "ACTIVE") {
      return subscription;
    }

    const periodEnd = subscription.currentPeriodEnd;
    const now = new Date();

    // Missing or invalid periods are blocked by the
    // validity helper; they are handled separately.
    if (
      !periodEnd ||
      !Number.isFinite(periodEnd.getTime()) ||
      periodEnd > now
    ) {
      return subscription;
    }

    // Update the stored subscription status.
    const updatedSubscription =
      await tx.organizationSubscription.update({
        where: {
          organizationId,
        },
        data: {
          status: "EXPIRED",
        },
      });

    // Record expiration in the same transaction.
    // No user initiated this automatic system action.
    await tx.subscriptionAuditLog.create({
      data: {
        organizationId,
        actorUserId: null,
        action: "EXPIRED",

        previousPlan: subscription.plan,
        newPlan: updatedSubscription.plan,

        previousStatus: subscription.status,
        newStatus: updatedSubscription.status,
      },
    });

    return updatedSubscription;
  });
}
