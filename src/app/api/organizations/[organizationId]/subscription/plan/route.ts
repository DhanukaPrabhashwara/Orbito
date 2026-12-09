
import { NextResponse } from "next/server";

import {
    requireOrganizationPermission,
    OrganizationAccessError,
} from "@/lib/organization/service";

import { prisma } from "@/lib/prisma";
import { getPlanLimits } from "@/lib/subscriptions/plans";

import type {
    SubscriptionPlan,
} from "@/generated/prisma/enums";

type RouteContext = {
    params: Promise<{
        organizationId: string;
    }>;
};

const validPlans: SubscriptionPlan[] = [
    "FREE",
    "PRO",
    "BUSINESS",
];

// PATCH: Change an organization's simulated
// subscription plan. Only OWNER may do this.
export async function PATCH(
    request: Request,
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
                        "Only the organization owner can change the subscription plan.",
                },
                { status: 403 }
            );
        }

        let body: unknown;

        try {
            body = await request.json();
        } catch {
            return NextResponse.json(
                { error: "Invalid JSON request body." },
                { status: 400 }
            );
        }

        if (
            !body ||
            typeof body !== "object" ||
            Array.isArray(body)
        ) {
            return NextResponse.json(
                { error: "Invalid request body." },
                { status: 400 }
            );
        }

        const { plan } = body as {
            plan?: unknown;
        };

        if (
            typeof plan !== "string" ||
            !validPlans.includes(plan as SubscriptionPlan)
        ) {
            return NextResponse.json(
                {
                    error:
                        "Invalid subscription plan. Choose FREE, PRO, or BUSINESS.",
                },
                { status: 400 }
            );
        }

        const targetPlan = plan as SubscriptionPlan;
        const orgId = context.organization.id;

        const result = await prisma.$transaction(
            async (tx) => {
                // Serialize changes with project creation
                // and invitation creation/acceptance.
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

                // Revalidate OWNER membership inside
                // the transaction before changing anything.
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

                if (subscription.status !== "ACTIVE") {
                    return {
                        type: "SUBSCRIPTION_INACTIVE" as const,
                    };
                }

                if (subscription.plan === targetPlan) {
                    return {
                        type: "UNCHANGED" as const,
                        subscription,
                    };
                }

                // Lock this organization's projects.
                // Task creation uses a project row lock,
                // preventing it from racing these checks.
                await tx.$queryRaw`
          SELECT "id"
          FROM "Project"
          WHERE "organizationId" = ${orgId}
          ORDER BY "id"
          FOR UPDATE
        `;

                const limits = getPlanLimits(targetPlan);

                // Check project usage.
                const projects = await tx.project.findMany({
                    where: {
                        organizationId: orgId,
                    },
                    select: {
                        id: true,
                        name: true,
                        _count: {
                            select: {
                                tasks: true,
                            },
                        },
                    },
                });

                if (
                    limits.maxProjects !== null &&
                    projects.length > limits.maxProjects
                ) {
                    return {
                        type: "LIMIT_EXCEEDED" as const,
                        error:
                            `Cannot switch to ${targetPlan}. ` +
                            `Your organization has ${projects.length} projects, ` +
                            `but this plan allows ${limits.maxProjects}.`,
                    };
                }

                // Pending, unexpired invitations reserve seats.
                const now = new Date();

                const [
                    memberCount,
                    pendingInvitationCount,
                ] = await Promise.all([
                    tx.membership.count({
                        where: {
                            organizationId: orgId,
                        },
                    }),

                    tx.organizationInvitation.count({
                        where: {
                            organizationId: orgId,
                            status: "PENDING",
                            expiresAt: {
                                gt: now,
                            },
                        },
                    }),
                ]);

                const usedSeats =
                    memberCount + pendingInvitationCount;

                if (
                    limits.maxMembers !== null &&
                    usedSeats > limits.maxMembers
                ) {
                    return {
                        type: "LIMIT_EXCEEDED" as const,
                        error:
                            `Cannot switch to ${targetPlan}. ` +
                            `Your organization uses ${usedSeats} member seats ` +
                            `(${memberCount} members and ` +
                            `${pendingInvitationCount} pending invitations), ` +
                            `but this plan allows ${limits.maxMembers}.`,
                    };
                }

                // Check each project's task count independently.
                if (limits.maxTasks !== null) {
                    const overLimitProject = projects.find(
                        (project) =>
                            project._count.tasks > limits.maxTasks!
                    );

                    if (overLimitProject) {
                        return {
                            type: "LIMIT_EXCEEDED" as const,
                            error:
                                `Cannot switch to ${targetPlan}. ` +
                                `Project "${overLimitProject.name}" has ` +
                                `${overLimitProject._count.tasks} tasks, ` +
                                `but this plan allows ${limits.maxTasks} ` +
                                `tasks per project.`,
                        };
                    }
                }


                // Update the subscription plan.
                // Preserve its existing ACTIVE status.
                const updatedSubscription =
                    await tx.organizationSubscription.update({
                        where: {
                            organizationId: orgId,
                        },
                        data: {
                            plan: targetPlan,
                        },
                    });

                // Record the plan change in the same transaction.
                // If audit logging fails, the subscription update
                // is rolled back automatically.
                await tx.subscriptionAuditLog.create({
                    data: {
                        organizationId: orgId,
                        actorUserId: context.user.id,
                        action: "PLAN_CHANGED",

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
            }
        );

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
                            "Only the organization owner can change the subscription plan.",
                    },
                    { status: 403 }
                );

            case "SUBSCRIPTION_NOT_FOUND":
                return NextResponse.json(
                    {
                        error: "Organization subscription not found.",
                    },
                    { status: 409 }
                );

            case "SUBSCRIPTION_INACTIVE":
                return NextResponse.json(
                    {
                        error:
                            "The subscription must be active to change plans.",
                    },
                    { status: 403 }
                );

            case "LIMIT_EXCEEDED":
                return NextResponse.json(
                    {
                        error: result.error,
                    },
                    { status: 409 }
                );

            case "UNCHANGED":
                return NextResponse.json({
                    message: "Subscription plan is already selected.",
                    subscription: {
                        plan: result.subscription.plan,
                        status: result.subscription.status,
                    },
                });

            case "SUCCESS":
                return NextResponse.json({
                    message:
                        "Subscription plan updated successfully.",
                    subscription: {
                        plan: result.subscription.plan,
                        status: result.subscription.status,
                    },
                });
        }
    } catch (error) {
        if (error instanceof OrganizationAccessError) {
            return NextResponse.json(
                { error: error.message },
                {
                    status:
                        error.code === "UNAUTHENTICATED"
                            ? 401
                            : 403,
                }
            );
        }

        console.error(
            "Change subscription plan error:",
            error
        );

        return NextResponse.json(
            {
                error: "Failed to update subscription plan.",
            },
            { status: 500 }
        );
    }
}
