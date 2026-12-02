
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";

import { getActiveWorkspaceMembership } from
  "@/lib/organization/active-workspace";

import SubscriptionClient from
  "@/components/dashboard/SubscriptionClient";

export const instant = false;

export default async function SubscriptionPage() {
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
    <SubscriptionClient
      organizationId={membership.organizationId}
      currentRole={membership.role}
    />
  );
}
