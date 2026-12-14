
"use client";

import { useEffect, useState } from "react";

import {
  LoadingState,
  Notice,
  PageHeader,
} from "@/components/ui";

type AnalyticsResponse = {
  success: boolean;
  organization: {
    id: string;
    name: string;
  };
  analytics: {
    projects: {
      total: number;
      byStatus: Record<string, number>;
    };
    tasks: {
      total: number;
      completed: number;
      completionPercentage: number;
      byStatus: Record<string, number>;
    };
    members: {
      total: number;
    };
  };
};

type Props = {
  organizationId: string;
};

export default function AnalyticsClient({
  organizationId,
}: Props) {
  const [data, setData] =
    useState<AnalyticsResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadAnalytics() {
      setLoading(true);
      setError("");
      setData(null);

      try {
        const response = await fetch(
          `/api/organizations/${organizationId}/analytics`,
          {
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.error || "Failed to load analytics."
          );
        }

        if (!controller.signal.aborted) {
          setData(result as AnalyticsResponse);
        }
      } catch (err) {
        if (
          !controller.signal.aborted
        ) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load analytics."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadAnalytics();

    return () => controller.abort();
  }, [organizationId]);

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Workspace overview"
          title="Organization Analytics"
          description="Loading organization statistics."
        />
        <LoadingState label="Loading organization analytics..." />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Workspace overview"
          title="Organization Analytics"
          description="Monitor your organization's performance."
        />

        <Notice error>
          {error || "Analytics data is unavailable."}
        </Notice>
      </div>
    );
  }

  const { analytics, organization } = data;

  const cards = [
    {
      title: "Total Projects",
      value: analytics.projects.total,
      description: "Projects in this workspace",
    },
    {
      title: "Total Tasks",
      value: analytics.tasks.total,
      description: "Tasks across all projects",
    },
    {
      title: "Completed Tasks",
      value: analytics.tasks.completed,
      description:
        `${analytics.tasks.completionPercentage}% completion rate`,
    },
    {
      title: "Team Members",
      value: analytics.members.total,
      description: "Organization members",
    },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Workspace overview"
        title="Organization Analytics"
        description={`Performance overview for ${organization.name}.`}
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.title}
            className="ui-panel p-6"
          >
            <p className="text-sm font-medium text-slate-500">
              {card.title}
            </p>

            <p className="mt-4 text-3xl font-semibold tracking-tight text-slate-900">
              {card.value}
            </p>

            <p className="mt-2 text-xs text-slate-500">
              {card.description}
            </p>
          </div>
        ))}
      </section>
    </div>
  );
}
