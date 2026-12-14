
import { NextResponse } from "next/server";

import {
    OrganizationAccessError,
    requireOrganizationPermission,
} from "@/lib/organization/service";

import { prisma } from "@/lib/prisma";

import type {
    SubscriptionStatus,
} from "@/generated/prisma/enums";

type RouteContext = {
    params: Promise<{
        organizationId: string;
    }>;
};

const allowedStatuses: SubscriptionStatus[] = [
    "ACTIVE",
    "CANCELED",
];

// PATCH: Cancel or reactivate a simulated subscription.
// Only the organization OWNER can perform this action.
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
                        "Only the organization owner can manage subscription status.",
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

        const { status } = body as {
            status?: unknown;
        };

        if (
            typeof status !== "string" ||
            !allowedStatuses.includes(
                status as SubscriptionStatus
            )
        ) {
            return NextResponse.json(
                {
                    error:
                        "Invalid subscription status. Choose ACTIVE or CANCELED.",
                },
                { status: 400 }
            );
        }

        const targetStatus = status as SubscriptionStatus;
        const orgId = context.organization.id;

        const result = await prisma.$transaction(
            async (tx) => {
                // Coordinate with other organization-level
                // operations that use this same row lock.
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

                // Recheck membership after obtaining the lock.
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

                if (subscription.status === targetStatus) {
                    return {
                        type: "UNCHANGED" as const,
                        subscription,
                    };
                }

                // Reactivating a paid subscription must not
                // bypass an expired or invalid billing period.
                if (
                    targetStatus === "ACTIVE" &&
                    subscription.plan !== "FREE"
                ) {
                    const start = subscription.currentPeriodStart;
                    const end = subscription.currentPeriodEnd;
                    const now = new Date();

                    if (
                        !start ||
                        !end ||
                        !Number.isFinite(start.getTime()) ||
                        !Number.isFinite(end.getTime()) ||
                        end <= start ||
                        start > now ||
                        end <= now
                    ) {
                        return {
                            type: "RENEWAL_REQUIRED" as const,
                        };
                    }
                }

                // Update the subscription status.
                // Preserve the existing plan and organization data.
                const updatedSubscription =
                    await tx.organizationSubscription.update({
                        where: {
                            organizationId: orgId,
                        },
                        data: {
                            status: targetStatus,
                        },
                    });

                // Record the lifecycle change in the same
                // transaction as the subscription update.
                // Both operations succeed or roll back together.
                await tx.subscriptionAuditLog.create({
                    data: {
                        organizationId: orgId,
                        actorUserId: context.user.id,
                        action: "STATUS_CHANGED",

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

            case "RENEWAL_REQUIRED":
                return NextResponse.json(
                    {
                        error:
                            "The paid subscription period is expired or invalid. Renew the subscription instead of reactivating it.",
                    },
                    { status: 409 }
                );

            case "NOT_FOUND":
                return NextResponse.json(
                    { error: "Organization not found." },
                    { status: 404 }
                );

            case "FORBIDDEN":
                return NextResponse.json(
                    {
                        error:
                            "Only the organization owner can manage subscription status.",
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

            case "UNCHANGED":
                return NextResponse.json({
                    message: "Subscription status is already selected.",
                    subscription: {
                        plan: result.subscription.plan,
                        status: result.subscription.status,
                    },
                });

            case "SUCCESS":
                return NextResponse.json({
                    message:
                        targetStatus === "CANCELED"
                            ? "Subscription canceled successfully."
                            : "Subscription reactivated successfully.",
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
            "Update subscription status error:",
            error
        );

        return NextResponse.json(
            {
                error: "Failed to update subscription status.",
            },
            { status: 500 }
        );
    }
}
