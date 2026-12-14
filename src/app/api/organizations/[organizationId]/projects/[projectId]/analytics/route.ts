
import { NextResponse } from "next/server";

import {
  requireOrganizationPermission,
  OrganizationAccessError,
} from "@/lib/organization/service";

import { prisma } from "@/lib/prisma";
import { TaskStatus } from "@/generated/prisma/client";

type RouteContext = {
  params: Promise<{
    organizationId: string;
    projectId: string;
  }>;
};

// GET: Retrieve analytics for a single project.
export async function GET(
  _request: Request,
  { params }: RouteContext
) {
  try {
    const { organizationId, projectId } = await params;

    // Verify authentication, organization membership,
    // and permission before querying project data.
    const context = await requireOrganizationPermission(
      organizationId,
      "VIEW_PROJECTS"
    );

    // Verify the project belongs to this organization.
    const project = await prisma.project.findFirst({
      where: {
        id: projectId,
        organizationId: context.organization.id,
      },
      select: {
        id: true,
        name: true,
        status: true,
      },
    });

    if (!project) {
      return NextResponse.json(
        { error: "Project not found." },
        { status: 404 }
      );
    }

    const [
      totalTasks,
      statusGroups,
      unassignedTasks,
      projectMembers,
    ] = await Promise.all([
      prisma.task.count({
        where: {
          projectId: project.id,
        },
      }),

      prisma.task.groupBy({
        by: ["status"],
        where: {
          projectId: project.id,
        },
        _count: {
          _all: true,
        },
      }),

      prisma.task.count({
        where: {
          projectId: project.id,
          assignedToMembershipId: null,
        },
      }),

      prisma.projectMember.count({
        where: {
          projectId: project.id,
          membership: {
            organizationId: context.organization.id,
          },
        },
      }),
    ]);

    // Include every task status, including zero counts.
    const tasksByStatus = Object.fromEntries(
      Object.values(TaskStatus).map((status) => [
        status,
        statusGroups.find(
          (group) => group.status === status
        )?._count._all ?? 0,
      ])
    ) as Record<TaskStatus, number>;

    const completedTasks = tasksByStatus.DONE;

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

      project,

      analytics: {
        tasks: {
          total: totalTasks,
          completed: completedTasks,
          unassigned: unassignedTasks,
          completionPercentage,
          byStatus: tasksByStatus,
        },

        members: {
          total: projectMembers,
        },
      },
    });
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

    console.error("Get project analytics error:", error);

    return NextResponse.json(
      { error: "Failed to retrieve project analytics." },
      { status: 500 }
    );
  }
}
