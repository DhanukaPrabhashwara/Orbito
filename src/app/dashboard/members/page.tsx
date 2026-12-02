
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";

import { getActiveWorkspaceMembership } from
  "@/lib/organization/active-workspace";

import MembersClient from "@/components/dashboard/MembersClient";

export const instant = false;

export default async function MembersPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/login");
  }

  const membership =
    await getActiveWorkspaceMembership(session.user.id);

  if (!membership) {
    redirect("/login");
  }

  return (
    <MembersClient
      organizationId={membership.organizationId}
      currentRole={membership.role}
    />
  );
}
