
import { NextResponse } from "next/server";

import {
  requireOrganizationPermission,
  OrganizationAccessError,
} from "@/lib/organization/service";

import { prisma } from "@/lib/prisma";

import {
  ProjectStatus,
  TaskStatus,
} from "@/generated/prisma/client";

type RouteContext = {
  params: Promise<{
    organizationId: string;
  }>;
};

// GET: Organization-wide project, task,
// and membership analytics.
export async function GET(
  _request: Request,
  { params }: RouteContext
) {
  try {
    const { organizationId } = await params;

    // Verify authentication, organization membership,
    // and permission before accessing analytics.
    const context = await requireOrganizationPermission(
      organizationId,
      "VIEW_PROJECTS"
    );

    const orgId = context.organization.id;

    // Every query is explicitly scoped to this organization.
    const [
      totalProjects,
      totalTasks,
      totalMembers,
      projectsByStatus,
      tasksByStatus,
    ] = await Promise.all([
      prisma.project.count({
        where: {
          organizationId: orgId,
        },
      }),

      prisma.task.count({
        where: {
          project: {
            organizationId: orgId,
          },
        },
      }),

      prisma.membership.count({
        where: {
          organizationId: orgId,
        },
      }),

      prisma.project.groupBy({
        by: ["status"],
        where: {
          organizationId: orgId,
        },
        _count: {
          _all: true,
        },
      }),

      prisma.task.groupBy({
        by: ["status"],
        where: {
          project: {
            organizationId: orgId,
          },
        },
        _count: {
          _all: true,
        },
      }),
    ]);

    // Include all defined statuses, even when
    // the database count for a status is zero.
    const projectStatusCounts = Object.fromEntries(
      Object.values(ProjectStatus).map((status) => [
        status,
        projectsByStatus.find(
          (item) => item.status === status
        )?._count._all ?? 0,
      ])
    ) as Record<ProjectStatus, number>;

    const taskStatusCounts = Object.fromEntries(
      Object.values(TaskStatus).map((status) => [
        status,
        tasksByStatus.find(
          (item) => item.status === status
        )?._count._all ?? 0,
      ])
    ) as Record<TaskStatus, number>;

    const completedTasks = taskStatusCounts.DONE;

    const completionPercentage =
      totalTasks === 0
        ? 0
        : Math.round(
            (completedTasks / totalTasks) * 100
          );

    return NextResponse.json({
      success: true,

      organization: {
        id: context.organization.id,
        name: context.organization.name,
      },

      analytics: {
        projects: {
          total: totalProjects,
          byStatus: projectStatusCounts,
        },

        tasks: {
          total: totalTasks,
          completed: completedTasks,
          completionPercentage,
          byStatus: taskStatusCounts,
        },

        members: {
          total: totalMembers,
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
      "Get organization analytics error:",
      error
    );

    return NextResponse.json(
      {
        error: "Failed to retrieve organization analytics.",
      },
      { status: 500 }
    );
  }
}
