
"use client";

import { useEffect, useState } from "react";

type ProjectAnalyticsResponse = {
  success: boolean;
  analytics: {
    tasks: {
      total: number;
      completed: number;
      unassigned: number;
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
  projectId: string;
  refreshKey: string;
};

const taskStatuses = [
  { key: "TODO", label: "To Do", color: "bg-slate-400" },
  {
    key: "IN_PROGRESS",
    label: "In Progress",
    color: "bg-blue-500",
  },
  {
    key: "IN_REVIEW",
    label: "In Review",
    color: "bg-amber-500",
  },
  {
    key: "DONE",
    label: "Done",
    color: "bg-emerald-500",
  },
];

export default function ProjectAnalytics({
  organizationId,
  projectId,
  refreshKey,
}: Props) {
  const [data, setData] =
    useState<ProjectAnalyticsResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function fetchAnalytics() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(
          `/api/organizations/${organizationId}/projects/${projectId}/analytics`,
          {
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.error || "Failed to load project analytics."
          );
        }

        if (!controller.signal.aborted) {
          setData(result as ProjectAnalyticsResponse);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load project analytics."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchAnalytics();

    return () => controller.abort();
  }, [organizationId, projectId, refreshKey]);

  return (
    <section className="ui-panel p-6">
      <div className="mb-6">
        <h2 className="text-base font-semibold text-slate-900">
          Project Analytics
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          Task completion and workflow statistics for this project.
        </p>
      </div>

      {loading ? (
        <p role="status" className="py-8 text-sm text-slate-500">
          Loading project analytics...
        </p>
      ) : error ? (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : !data ? (
        <p className="text-sm text-slate-500">
          Project analytics are unavailable.
        </p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: "Total Tasks",
                value: data.analytics.tasks.total,
              },
              {
                label: "Completed Tasks",
                value: data.analytics.tasks.completed,
              },
              {
                label: "Completion Rate",
                value:
                  `${data.analytics.tasks.completionPercentage}%`,
              },
              {
                label: "Unassigned Tasks",
                value: data.analytics.tasks.unassigned,
              },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-xl border border-slate-100 bg-slate-50 p-4"
              >
                <p className="text-xs text-slate-500">
                  {card.label}
                </p>

                <p className="mt-2 text-2xl font-semibold text-slate-900">
                  {card.value}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-7">
            <div className="mb-5 flex items-center justify-between gap-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Task Status Distribution
              </h3>

              <span className="text-xs text-slate-500">
                {data.analytics.members.total} project members
              </span>
            </div>

            {data.analytics.tasks.total === 0 ? (
              <p className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">
                No tasks available for this project.
              </p>
            ) : (
              <div className="space-y-5">
                {taskStatuses.map((status) => {
                  const count =
                    data.analytics.tasks.byStatus[status.key] ?? 0;

                  const width =
                    (count /
                      Math.max(
                        1,
                        ...Object.values(
                          data.analytics.tasks.byStatus
                        )
                      )) *
                    100;

                  return (
                    <div key={status.key}>
                      <div className="mb-2 flex items-center justify-between">
                        <span className="flex items-center gap-2 text-sm text-slate-700">
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${status.color}`}
                          />
                          {status.label}
                        </span>

                        <span className="text-sm font-semibold text-slate-900">
                          {count}
                        </span>
                      </div>

                      <div
                        role="progressbar"
                        aria-label={`${status.label} tasks`}
                        aria-valuemin={0}
                        aria-valuemax={data.analytics.tasks.total}
                        aria-valuenow={count}
                        className="h-3 overflow-hidden rounded-full bg-slate-100"
                      >
                        <div
                          className={`h-full rounded-full ${status.color}`}
                          style={{ width: `${width}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
