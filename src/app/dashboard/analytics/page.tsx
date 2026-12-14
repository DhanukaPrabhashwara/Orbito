
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { getActiveWorkspaceMembership } from
  "@/lib/organization/active-workspace";

import AnalyticsClient from "./AnalyticsClient";

export const instant = false;

export default async function AnalyticsPage() {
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
    <AnalyticsClient
      key={membership.organizationId}
      organizationId={membership.organizationId}
    />
  );
}
