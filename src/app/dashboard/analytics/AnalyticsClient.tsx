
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

    const taskStatuses = [
        {
            key: "TODO",
            label: "To Do",
            color: "bg-slate-400",
        },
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

    const maxTaskCount = Math.max(
        1,
        ...taskStatuses.map(
            (status) => analytics.tasks.byStatus[status.key] ?? 0
        )
    );

    const projectStatuses = [
        {
            key: "PLANNING",
            label: "Planning",
            color: "bg-slate-400",
        },
        {
            key: "ACTIVE",
            label: "Active",
            color: "bg-blue-500",
        },
        {
            key: "ON_HOLD",
            label: "On Hold",
            color: "bg-amber-500",
        },
        {
            key: "COMPLETED",
            label: "Completed",
            color: "bg-emerald-500",
        },
        {
            key: "ARCHIVED",
            label: "Archived",
            color: "bg-violet-500",
        },
    ];

    const maxProjectCount = Math.max(
        1,
        ...projectStatuses.map(
            (status) =>
                analytics.projects.byStatus[status.key] ?? 0
        )
    );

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

            {/* Task status distribution */}
            <section className="ui-panel p-6">
                <div className="mb-6">
                    <h2 className="text-base font-semibold text-slate-900">
                        Task Status Distribution
                    </h2>

                    <p className="mt-1 text-sm text-slate-500">
                        Overview of tasks across different workflow stages.
                    </p>
                </div>

                {analytics.tasks.total === 0 ? (
                    <div className="rounded-xl bg-slate-50 px-4 py-10 text-center">
                        <p className="text-sm font-medium text-slate-700">
                            No tasks available
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                            Task statistics will appear when tasks are created.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-6">
                        {taskStatuses.map((status) => {
                            const count =
                                analytics.tasks.byStatus[status.key] ?? 0;

                            const width = (count / maxTaskCount) * 100;

                            return (
                                <div key={status.key}>
                                    <div className="mb-2 flex items-center justify-between gap-4">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className={`h-2.5 w-2.5 rounded-full ${status.color}`}
                                            />

                                            <span className="text-sm font-medium text-slate-700">
                                                {status.label}
                                            </span>
                                        </div>

                                        <span className="text-sm font-semibold text-slate-900">
                                            {count}
                                        </span>
                                    </div>

                                    <div
                                        role="progressbar"
                                        aria-label={`${status.label} tasks`}
                                        aria-valuemin={0}
                                        aria-valuemax={maxTaskCount}
                                        aria-valuenow={count}
                                        className="h-3 overflow-hidden rounded-full bg-slate-100"
                                    >
                                        <div
                                            className={`h-full rounded-full transition-all duration-500 ${status.color}`}
                                            style={{ width: `${width}%` }}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>

            {/* Project status distribution */}
            <section className="ui-panel p-6">
                <div className="mb-6">
                    <h2 className="text-base font-semibold text-slate-900">
                        Project Status Distribution
                    </h2>

                    <p className="mt-1 text-sm text-slate-500">
                        Overview of projects across different lifecycle stages.
                    </p>
                </div>

                {analytics.projects.total === 0 ? (
                    <div className="rounded-xl bg-slate-50 px-4 py-10 text-center">
                        <p className="text-sm font-medium text-slate-700">
                            No projects available
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                            Project statistics will appear when projects are created.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-6">
                        {projectStatuses.map((status) => {
                            const count =
                                analytics.projects.byStatus[status.key] ?? 0;

                            const width =
                                (count / maxProjectCount) * 100;

                            return (
                                <div key={status.key}>
                                    <div className="mb-2 flex items-center justify-between gap-4">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className={`h-2.5 w-2.5 rounded-full ${status.color}`}
                                            />

                                            <span className="text-sm font-medium text-slate-700">
                                                {status.label}
                                            </span>
                                        </div>

                                        <span className="text-sm font-semibold text-slate-900">
                                            {count}
                                        </span>
                                    </div>

                                    <div
                                        role="progressbar"
                                        aria-label={`${status.label} projects`}
                                        aria-valuemin={0}
                                        aria-valuemax={maxProjectCount}
                                        aria-valuenow={count}
                                        className="h-3 overflow-hidden rounded-full bg-slate-100"
                                    >
                                        <div
                                            className={`h-full rounded-full transition-all duration-500 ${status.color}`}
                                            style={{
                                                width: `${width}%`,
                                            }}
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>
        </div>
    );
}
