
import { NextResponse } from "next/server";

import {
  requireOrganizationPermission,
  OrganizationAccessError,
} from "@/lib/organization/service";

import { prisma } from "@/lib/prisma";
import { getPlanLimits } from "@/lib/subscriptions/plans";
import { checkSubscriptionValidity } from "@/lib/subscriptions/validity";
import { syncExpiredSubscription } from "@/lib/subscriptions/sync-expiration";

type RouteContext = {
  params: Promise<{
    organizationId: string;
  }>;
};

// GET: Retrieve subscription and resource usage
// for an organization.
export async function GET(
  _request: Request,
  { params }: RouteContext
) {
  try {
    const { organizationId } = await params;

    // Verify access to this organization.
    const context = await requireOrganizationPermission(
      organizationId,
      "VIEW_ORGANIZATION"
    );

    const orgId = context.organization.id;

    // Synchronize expired paid subscriptions before
    // returning the current subscription summary.
    //
    // The helper acquires the organization row lock
    // and atomically records an EXPIRED audit event.
    const subscription = await syncExpiredSubscription(orgId);

    if (!subscription) {
      return NextResponse.json(
        {
          error: "Organization subscription not found.",
        },
        { status: 409 }
      );
    }

    // Fetch resource usage after synchronization.
    const [
      currentMembers,
      pendingInvitations,
      projects,
    ] = await Promise.all([
      prisma.membership.count({
        where: {
          organizationId: orgId,
        },
      }),

      prisma.organizationInvitation.count({
        where: {
          organizationId: orgId,
          status: "PENDING",
          expiresAt: {
            gt: new Date(),
          },
        },
      }),

      prisma.project.findMany({
        where: {
          organizationId: orgId,
        },
        select: {
          id: true,
          name: true,
          status: true,
          _count: {
            select: {
              tasks: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
      }),
    ]);

    const limits = getPlanLimits(subscription.plan);

    // Determine whether the subscription is currently valid.
    // This also detects expired paid plans whose database
    // status has not yet been synchronized.
    const validity = checkSubscriptionValidity(subscription);

    // Project usage is organization-wide.
    const currentProjects = projects.length;

    const remainingProjects =
      limits.maxProjects === null
        ? null
        : Math.max(
            0,
            limits.maxProjects - currentProjects
          );

    // Pending invitations reserve membership seats.
    const usedMemberSeats =
      currentMembers + pendingInvitations;

    const remainingMemberSeats =
      limits.maxMembers === null
        ? null
        : Math.max(
            0,
            limits.maxMembers - usedMemberSeats
          );

    // Task limits apply to each project separately.
    const projectUsage = projects.map((project) => {
      const currentTasks = project._count.tasks;

      const remainingTasks =
        limits.maxTasks === null
          ? null
          : Math.max(
              0,
              limits.maxTasks - currentTasks
            );

      return {
        id: project.id,
        name: project.name,
        status: project.status,
        currentTasks,
        maxTasks: limits.maxTasks,
        remainingTasks,
      };
    });

    return NextResponse.json({
      success: true,

      organization: {
        id: context.organization.id,
        name: context.organization.name,
      },

      subscription: {
        plan: subscription.plan,

        // Report the effective status, including expiration.
        status: validity.effectiveStatus,

        // Preserve the stored status for lifecycle diagnostics.
        storedStatus: subscription.status,

        startedAt: subscription.startedAt,

        // FREE subscriptions do not require period dates.
        currentPeriodStart: subscription.currentPeriodStart,
        currentPeriodEnd: subscription.currentPeriodEnd,

        // Whether subscription-dependent operations are allowed.
        canUseResources: validity.canUseResources,

        // Explains why a subscription cannot use resources.
        validityReason: validity.reason,
      },

      usage: {
        projects: {
          current: currentProjects,
          limit: limits.maxProjects,
          remaining: remainingProjects,
        },

        members: {
          current: currentMembers,
          pendingInvitations,
          usedSeats: usedMemberSeats,
          limit: limits.maxMembers,
          remaining: remainingMemberSeats,
        },

        tasks: {
          limitPerProject: limits.maxTasks,
          projects: projectUsage,
        },
      },
    });
  } catch (error) {
    if (error instanceof OrganizationAccessError) {
      return NextResponse.json(
        {
          error: error.message,
        },
        {
          status:
            error.code === "UNAUTHENTICATED"
              ? 401
              : 403,
        }
      );
    }

    console.error(
      "Get organization subscription summary error:",
      error
    );

    return NextResponse.json(
      {
        error: "Failed to retrieve subscription summary.",
      },
      { status: 500 }
    );
  }
}
