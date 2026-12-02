
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import {
  Icon,
  LoadingState,
  Notice,
  PageHeader,
} from "@/components/ui";

type SubscriptionPlan = "FREE" | "PRO" | "BUSINESS";
type SubscriptionStatus = "ACTIVE" | "CANCELED";
type OrganizationRole = "OWNER" | "MANAGER" | "EMPLOYEE";

type ResourceUsage = {
  current: number;
  limit: number | null;
  remaining: number | null;
};

type ProjectTaskUsage = {
  id: string;
  name: string;
  status: string;
  currentTasks: number;
  maxTasks: number | null;
  remainingTasks: number | null;
};

type SubscriptionSummary = {
  success: boolean;
  organization: {
    id: string;
    name: string;
  };
  subscription: {
    plan: SubscriptionPlan;
    status: SubscriptionStatus;
    startedAt: string;
  };
  usage: {
    projects: ResourceUsage;
    members: {
      current: number;
      pendingInvitations: number;
      usedSeats: number;
      limit: number | null;
      remaining: number | null;
    };
    tasks: {
      limitPerProject: number | null;
      projects: ProjectTaskUsage[];
    };
  };
};

type Props = {
  organizationId: string;
  currentRole: OrganizationRole;
};

function formatLimit(limit: number | null) {
  return limit === null ? "Unlimited" : limit.toString();
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(date));
}

function getPercentage(
  used: number,
  limit: number | null
) {
  if (limit === null) return 0;
  if (limit === 0) return 100;

  return Math.min(100, (used / limit) * 100);
}

function UsageCard({
  title,
  current,
  limit,
  description,
}: {
  title: string;
  current: number;
  limit: number | null;
  description: string;
}) {
  const atLimit = limit !== null && current >= limit;

  return (
    <div className="ui-panel p-6">
      <p className="text-sm font-semibold text-slate-800">
        {title}
      </p>

      <div className="mt-4 flex items-end gap-1.5">
        <span className="text-3xl font-semibold text-slate-900">
          {current}
        </span>
        <span className="pb-1 text-sm text-slate-400">
          / {formatLimit(limit)}
        </span>
      </div>

      <div
        role="progressbar"
        aria-label={`${title} usage`}
        aria-valuemin={0}
        aria-valuemax={limit ?? undefined}
        aria-valuenow={limit === null ? undefined : current}
        className="mt-5 h-2 overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className={`h-full rounded-full transition-all ${
            atLimit ? "bg-amber-500" : "bg-indigo-600"
          }`}
          style={{
            width: `${getPercentage(current, limit)}%`,
          }}
        />
      </div>

      <p className="mt-3 text-xs leading-5 text-slate-500">
        {description}
      </p>
    </div>
  );
}

export default function SubscriptionClient({
  organizationId,
  currentRole,
}: Props) {
  const [summary, setSummary] =
    useState<SubscriptionSummary | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function fetchSubscription() {
      try {
        setLoading(true);
        setError("");
        setSummary(null);

        const response = await fetch(
          `/api/organizations/${organizationId}/subscription`,
          {
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || "Failed to load subscription."
          );
        }

        if (!controller.signal.aborted) {
          setSummary(data as SubscriptionSummary);
        }
      } catch (err) {
        if (
          err instanceof Error &&
          err.name === "AbortError"
        ) {
          return;
        }

        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load subscription."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    fetchSubscription();

    return () => controller.abort();
  }, [organizationId]);

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Workspace subscription"
          title="Subscription"
          description="Review your plan and resource usage."
        />

        <div className="ui-panel">
          <LoadingState label="Loading subscription..." />
        </div>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Workspace subscription"
          title="Subscription"
          description="Review your plan and resource usage."
        />

        <Notice error>
          {error || "Subscription information is unavailable."}
        </Notice>
      </div>
    );
  }

  const { subscription, usage, organization } = summary;

  const active = subscription.status === "ACTIVE";

  const memberLimitReached =
    usage.members.limit !== null &&
    usage.members.usedSeats >= usage.members.limit;

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Workspace subscription"
        title="Subscription"
        description={`Manage visibility into the subscription and resource usage for ${organization.name}.`}
      />

      {/* Current plan */}
      <section className="ui-panel overflow-hidden">
        <div className="flex flex-col justify-between gap-5 p-6 sm:flex-row sm:items-start">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Current plan
            </p>

            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
              {subscription.plan}
              <span className="ml-2 text-lg font-medium text-slate-500">
                Plan
              </span>
            </h2>

            <p className="mt-2 text-sm text-slate-500">
              Subscription started {formatDate(subscription.startedAt)}
            </p>
          </div>

          <span
            className={`inline-flex w-fit items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${
              active
                ? "bg-emerald-50 text-emerald-700"
                : "bg-amber-50 text-amber-700"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                active ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            {active ? "Active" : "Canceled"}
          </span>
        </div>

        <div className="border-t border-slate-100 bg-slate-50/70 px-6 py-4">
          <p className="text-xs leading-5 text-slate-500">
            Subscription information is currently read-only.
            Plan changes and billing will be introduced separately.
          </p>
        </div>
      </section>

      {!active && (
        <Notice error>
          This subscription is not active. Creating new
          projects, sending invitations, and creating tasks
          may be restricted.
        </Notice>
      )}

      {/* Resource usage */}
      <section>
        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-900">
            Resource usage
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            See how much of your plan's capacity is in use.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <UsageCard
            title="Projects"
            current={usage.projects.current}
            limit={usage.projects.limit}
            description={
              usage.projects.remaining === null
                ? "Unlimited projects available."
                : `${usage.projects.remaining} project slots remaining.`
            }
          />

          <UsageCard
            title="Member seats"
            current={usage.members.usedSeats}
            limit={usage.members.limit}
            description={
              `${usage.members.current} members and ` +
              `${usage.members.pendingInvitations} pending invitations.`
            }
          />
        </div>

        {memberLimitReached && (
          <p className="mt-3 text-sm text-amber-700">
            All member seats are currently reserved or occupied.
          </p>
        )}
      </section>

      {/* Tasks per project */}
      <section className="ui-panel p-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Task capacity
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Task limits apply separately to each project.
            </p>
          </div>

          <span className="w-fit rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            {usage.tasks.limitPerProject === null
              ? "Unlimited tasks"
              : `${usage.tasks.limitPerProject} per project`}
          </span>
        </div>

        {usage.tasks.projects.length === 0 ? (
          <div className="mt-6 rounded-xl border border-dashed border-slate-200 p-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              No projects yet
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Project task usage will appear here once a
              project is created.
            </p>

            {currentRole !== "EMPLOYEE" && (
              <Link
                href="/dashboard/projects"
                className="mt-4 inline-flex text-sm font-semibold text-indigo-600 hover:text-indigo-800"
              >
                View projects
              </Link>
            )}
          </div>
        ) : (
          <div className="mt-6 divide-y divide-slate-100">
            {usage.tasks.projects.map((project) => {
              const atLimit =
                project.maxTasks !== null &&
                project.currentTasks >= project.maxTasks;

              return (
                <div
                  key={project.id}
                  className="py-5 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <Link
                        href={`/dashboard/projects/${project.id}`}
                        className="text-sm font-semibold text-slate-800 transition hover:text-indigo-600"
                      >
                        {project.name}
                      </Link>

                      <p className="mt-1 text-xs text-slate-400">
                        {project.status.replaceAll("_", " ")}
                      </p>
                    </div>

                    <span className="text-sm font-medium text-slate-700">
                      {project.currentTasks} /{" "}
                      {formatLimit(project.maxTasks)}
                    </span>
                  </div>

                  <div
                    role="progressbar"
                    aria-label={`${project.name} task usage`}
                    aria-valuemin={0}
                    aria-valuemax={project.maxTasks ?? undefined}
                    aria-valuenow={
                      project.maxTasks === null
                        ? undefined
                        : project.currentTasks
                    }
                    className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"
                  >
                    <div
                      className={`h-full rounded-full ${
                        atLimit ? "bg-amber-500" : "bg-indigo-600"
                      }`}
                      style={{
                        width: `${getPercentage(
                          project.currentTasks,
                          project.maxTasks
                        )}%`,
                      }}
                    />
                  </div>

                  <p
                    className={`mt-2 text-xs ${
                      atLimit
                        ? "text-amber-700"
                        : "text-slate-500"
                    }`}
                  >
                    {project.remainingTasks === null
                      ? "Unlimited tasks available."
                      : atLimit
                        ? "Task limit reached."
                        : `${project.remainingTasks} task slots remaining.`}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Icon name="lock" className="h-4 w-4" />
        Subscription usage is scoped to your organization.
      </div>
    </div>
  );
}
