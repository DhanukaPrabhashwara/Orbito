import { NextResponse } from "next/server";

import {
  OrganizationAccessError,
  requireOrganizationPermission,
} from "@/lib/organization/service";

import { prisma } from "@/lib/prisma";

type RouteContext = {
  params: Promise<{
    organizationId: string;
  }>;
};

const SUBSCRIPTION_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

// POST: Renew an expired simulated paid subscription.
// Only the organization OWNER can renew.
export async function POST(
  _request: Request,
  { params }: RouteContext
) {
  try {
    const { organizationId } = await params;

    const context = await requireOrganizationPermission(
      organizationId,
      "VIEW_ORGANIZATION"
    );

    if (context.membership.role !== "OWNER") {
      return NextResponse.json(
        {
          error:
            "Only the organization owner can renew the subscription.",
        },
        { status: 403 }
      );
    }

    const orgId = context.organization.id;

    const result = await prisma.$transaction(async (tx) => {
      // Serialize renewal with other organization-level
      // subscription and resource operations.
      const organizations = await tx.$queryRaw<
        { id: string }[]
      >`
        SELECT "id"
        FROM "Organization"
        WHERE "id" = ${orgId}
        FOR UPDATE
      `;

      if (organizations.length === 0) {
        return {
          type: "NOT_FOUND" as const,
        };
      }

      // Revalidate OWNER membership after acquiring the lock.
      const membership = await tx.membership.findUnique({
        where: {
          userId_organizationId: {
            userId: context.user.id,
            organizationId: orgId,
          },
        },
        select: {
          role: true,
        },
      });

      if (!membership || membership.role !== "OWNER") {
        return {
          type: "FORBIDDEN" as const,
        };
      }

      const subscription =
        await tx.organizationSubscription.findUnique({
          where: {
            organizationId: orgId,
          },
        });

      if (!subscription) {
        return {
          type: "SUBSCRIPTION_NOT_FOUND" as const,
        };
      }

      // FREE subscriptions never require renewal.
      if (subscription.plan === "FREE") {
        return {
          type: "FREE_PLAN" as const,
        };
      }

      const now = new Date();

      const start = subscription.currentPeriodStart;
      const end = subscription.currentPeriodEnd;

      // Check whether the stored paid period is valid.
      const hasValidRemainingPeriod =
        start !== null &&
        end !== null &&
        Number.isFinite(start.getTime()) &&
        Number.isFinite(end.getTime()) &&
        end > start &&
        start <= now &&
        end > now;

      // Do not allow an early renewal of a valid period.
      // A canceled subscription with time remaining
      // should use the existing reactivation endpoint.
      if (
        subscription.status !== "EXPIRED" &&
        hasValidRemainingPeriod
      ) {
        return {
          type:
            subscription.status === "CANCELED"
              ? ("REACTIVATE_INSTEAD" as const)
              : ("ALREADY_ACTIVE" as const),
        };
      }

      // Begin a new 30-day simulated subscription period.
      const periodStart = now;
      const periodEnd = new Date(
        now.getTime() + SUBSCRIPTION_PERIOD_MS
      );

      const updatedSubscription =
        await tx.organizationSubscription.update({
          where: {
            organizationId: orgId,
          },
          data: {
            status: "ACTIVE",
            currentPeriodStart: periodStart,
            currentPeriodEnd: periodEnd,
          },
        });

      // The renewal and its audit record must succeed
      // together inside the same transaction.
      await tx.subscriptionAuditLog.create({
        data: {
          organizationId: orgId,
          actorUserId: context.user.id,
          action: "RENEWED",

          previousPlan: subscription.plan,
          newPlan: updatedSubscription.plan,

          previousStatus: subscription.status,
          newStatus: updatedSubscription.status,
        },
      });

      return {
        type: "SUCCESS" as const,
        subscription: updatedSubscription,
      };
    });

    switch (result.type) {
      case "NOT_FOUND":
        return NextResponse.json(
          { error: "Organization not found." },
          { status: 404 }
        );

      case "FORBIDDEN":
        return NextResponse.json(
          {
            error:
              "Only the organization owner can renew the subscription.",
          },
          { status: 403 }
        );

      case "SUBSCRIPTION_NOT_FOUND":
        return NextResponse.json(
          { error: "Organization subscription not found." },
          { status: 409 }
        );

      case "FREE_PLAN":
        return NextResponse.json(
          {
            error:
              "FREE subscriptions do not require renewal.",
          },
          { status: 409 }
        );

      case "ALREADY_ACTIVE":
        return NextResponse.json(
          {
            error:
              "The paid subscription period is still valid. Renewal is not required.",
          },
          { status: 409 }
        );

      case "REACTIVATE_INSTEAD":
        return NextResponse.json(
          {
            error:
              "The canceled subscription still has a valid period. Reactivate it instead.",
          },
          { status: 409 }
        );

      case "SUCCESS":
        return NextResponse.json({
          message: "Subscription renewed successfully.",
          subscription: {
            plan: result.subscription.plan,
            status: result.subscription.status,
            currentPeriodStart:
              result.subscription.currentPeriodStart,
            currentPeriodEnd:
              result.subscription.currentPeriodEnd,
          },
        });
    }
  } catch (error) {
    if (error instanceof OrganizationAccessError) {
      return NextResponse.json(
        { error: error.message },
        {
          status:
            error.code === "UNAUTHENTICATED" ? 401 : 403,
        }
      );
    }

    console.error("Renew subscription error:", error);

    return NextResponse.json(
      {
        error: "Failed to renew subscription.",
      },
      { status: 500 }
    );
  }
}
