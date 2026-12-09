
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

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

// GET: Retrieve an organization's subscription audit history.
// Only the organization's OWNER can view audit records.
export async function GET(
  request: Request,
  { params }: RouteContext
) {
  try {
    const { organizationId } = await params;

    // Verify authentication, membership, and permission.
    const context = await requireOrganizationPermission(
      organizationId,
      "VIEW_ORGANIZATION"
    );

    if (context.membership.role !== "OWNER") {
      return NextResponse.json(
        {
          error:
            "Only the organization owner can view subscription history.",
        },
        { status: 403 }
      );
    }

    const url = new URL(request.url);

    const rawPage = url.searchParams.get("page");
    const rawLimit = url.searchParams.get("limit");

    // Validate pagination parameters.
    const page =
      rawPage === null ? 1 : Number(rawPage);

    const limit =
      rawLimit === null
        ? DEFAULT_PAGE_SIZE
        : Number(rawLimit);

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > MAX_PAGE_SIZE
    ) {
      return NextResponse.json(
        {
          error:
            "Invalid pagination parameters. Page must be positive and limit must be between 1 and 50.",
        },
        { status: 400 }
      );
    }

    const skip = (page - 1) * limit;

    if (!Number.isSafeInteger(skip)) {
      return NextResponse.json(
        {
          error: "Pagination range is too large.",
        },
        { status: 400 }
      );
    }

    // Scope every query to the authorized organization.
    const [total, records] = await Promise.all([
      prisma.subscriptionAuditLog.count({
        where: {
          organizationId: context.organization.id,
        },
      }),

      prisma.subscriptionAuditLog.findMany({
        where: {
          organizationId: context.organization.id,
        },
        orderBy: [
          { createdAt: "desc" },
          { id: "desc" },
        ],
        skip,
        take: limit,
        select: {
          id: true,
          action: true,
          previousPlan: true,
          newPlan: true,
          previousStatus: true,
          newStatus: true,
          createdAt: true,
          actor: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return NextResponse.json({
      success: true,

      organization: {
        id: context.organization.id,
        name: context.organization.name,
      },

      history: records,

      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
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
      "Get subscription audit history error:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to retrieve subscription audit history.",
      },
      { status: 500 }
    );
  }
}
