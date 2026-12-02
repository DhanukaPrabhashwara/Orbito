
import { NextResponse } from "next/server";
import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

import {
  ACTIVE_WORKSPACE_COOKIE,
} from "@/lib/organization/active-workspace";

// POST: Switch the authenticated user's active workspace.
export async function POST(request: Request) {
  try {
    const session = await auth.api.getSession({
      headers: await headers(),
    });

    if (!session) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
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

    const { organizationId } = body as {
      organizationId?: unknown;
    };

    if (
      typeof organizationId !== "string" ||
      !organizationId.trim()
    ) {
      return NextResponse.json(
        { error: "A valid organization ID is required." },
        { status: 400 }
      );
    }

    // Verify membership on the server.
    const membership = await prisma.membership.findUnique({
      where: {
        userId_organizationId: {
          userId: session.user.id,
          organizationId: organizationId.trim(),
        },
      },
      select: {
        organizationId: true,
        role: true,
        organization: {
          select: {
            name: true,
          },
        },
      },
    });

    if (!membership) {
      return NextResponse.json(
        {
          error:
            "You do not have access to this organization.",
        },
        { status: 403 }
      );
    }

    const response = NextResponse.json({
      message: "Active workspace updated successfully.",
      workspace: {
        id: membership.organizationId,
        name: membership.organization.name,
        role: membership.role,
      },
    });

    // Store only the organization ID.
    // Authorization is verified again when the cookie is read.
    response.cookies.set(
      ACTIVE_WORKSPACE_COOKIE,
      membership.organizationId,
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      }
    );

    return response;
  } catch (error) {
    console.error("Switch active workspace error:", error);

    return NextResponse.json(
      {
        error: "Failed to switch active workspace.",
      },
      { status: 500 }
    );
  }
}
