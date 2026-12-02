
import { cookies } from "next/headers";

import { prisma } from "@/lib/prisma";

export const ACTIVE_WORKSPACE_COOKIE =
  "orbito_active_organization";

export async function getActiveWorkspaceMembership(
  userId: string
) {
  // Retrieve only organizations this user belongs to.
  const memberships = await prisma.membership.findMany({
    where: {
      userId,
    },
    include: {
      organization: true,
    },
    orderBy: [
      { joinedAt: "asc" },
      { id: "asc" },
    ],
  });

  if (memberships.length === 0) {
    return null;
  }

  // Read the user's preferred organization.
  const cookieStore = await cookies();

  const selectedOrganizationId = cookieStore
    .get(ACTIVE_WORKSPACE_COOKIE)
    ?.value;

  // Never trust the cookie without verifying membership.
  const selectedMembership = memberships.find(
    (membership) =>
      membership.organizationId === selectedOrganizationId
  );

  // A missing, invalid, or outdated selection falls back
  // to the user's earliest organization membership.
  return selectedMembership ?? memberships[0];
}

export async function getAvailableWorkspaces(
  userId: string
) {
  return prisma.membership.findMany({
    where: {
      userId,
    },
    select: {
      organizationId: true,
      role: true,
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
        },
      },
    },
    orderBy: [
      { joinedAt: "asc" },
      { id: "asc" },
    ],
  });
}
