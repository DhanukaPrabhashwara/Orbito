
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

import SubscriptionClient from "@/components/dashboard/SubscriptionClient";

export const instant = false;

export default async function SubscriptionPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/login");
  }

  // Follow the existing dashboard's organization selection
  // until active-workspace switching is implemented.
  const membership = await prisma.membership.findFirst({
    where: {
      userId: session.user.id,
    },
    select: {
      organizationId: true,
      role: true,
    },
  });

  if (!membership) {
    redirect("/dashboard");
  }

  return (
    <SubscriptionClient
      organizationId={membership.organizationId}
      currentRole={membership.role}
    />
  );
}
