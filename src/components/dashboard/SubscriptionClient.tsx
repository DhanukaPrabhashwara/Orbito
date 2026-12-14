"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import SubscriptionHistory from "@/components/dashboard/SubscriptionHistory";

import {
    Icon,
    LoadingState,
    Notice,
    PageHeader,
} from "@/components/ui";

type SubscriptionPlan = "FREE" | "PRO" | "BUSINESS";
type SubscriptionStatus = "ACTIVE" | "CANCELED" | "EXPIRED";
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
        storedStatus: SubscriptionStatus;
        startedAt: string;
        currentPeriodStart: string | null;
        currentPeriodEnd: string | null;
        canUseResources: boolean;
        validityReason:
        | "CANCELED"
        | "EXPIRED"
        | "MISSING_PERIOD"
        | "INVALID_PERIOD"
        | null;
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

type PlanDefinition = {
    plan: SubscriptionPlan;
    maxProjects: number | null;
    maxMembers: number | null;
    maxTasks: number | null;
    description: string;
};

const plans: PlanDefinition[] = [
    {
        plan: "FREE",
        maxProjects: 2,
        maxMembers: 3,
        maxTasks: 20,
        description: "For individuals and small teams.",
    },
    {
        plan: "PRO",
        maxProjects: 10,
        maxMembers: 15,
        maxTasks: 200,
        description: "For growing teams and larger projects.",
    },
    {
        plan: "BUSINESS",
        maxProjects: null,
        maxMembers: null,
        maxTasks: null,
        description: "For teams needing unlimited capacity.",
    },
];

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

function getPlanConflicts(
    summary: SubscriptionSummary,
    plan: PlanDefinition
): string[] {
    const conflicts: string[] = [];
    const { usage } = summary;

    if (
        plan.maxProjects !== null &&
        usage.projects.current > plan.maxProjects
    ) {
        conflicts.push(
            `${usage.projects.current} projects exceed the ` +
            `${plan.maxProjects}-project limit.`
        );
    }

    if (
        plan.maxMembers !== null &&
        usage.members.usedSeats > plan.maxMembers
    ) {
        conflicts.push(
            `${usage.members.usedSeats} occupied or reserved ` +
            `member seats exceed the ${plan.maxMembers}-seat limit.`
        );
    }

    if (plan.maxTasks !== null) {
        const projectsOverLimit =
            usage.tasks.projects.filter(
                (project) => project.currentTasks > plan.maxTasks!
            );

        for (const project of projectsOverLimit) {
            conflicts.push(
                `"${project.name}" has ${project.currentTasks} tasks; ` +
                `the limit is ${plan.maxTasks} per project.`
            );
        }
    }

    return conflicts;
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
    const atLimit =
        limit !== null && current >= limit;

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
                aria-valuenow={
                    limit === null ? undefined : current
                }
                className="mt-5 h-2 overflow-hidden rounded-full bg-slate-100"
            >
                <div
                    className={`h-full rounded-full transition-all ${atLimit
                        ? "bg-amber-500"
                        : "bg-indigo-600"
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

    const [changingPlan, setChangingPlan] =
        useState<SubscriptionPlan | null>(null);

    const [planError, setPlanError] = useState("");
    const [planSuccess, setPlanSuccess] = useState("");


    const [changingStatus, setChangingStatus] =
        useState(false);

    const [statusError, setStatusError] = useState("");
    const [statusSuccess, setStatusSuccess] = useState("");

    const [renewing, setRenewing] = useState(false);
    const [renewalError, setRenewalError] = useState("");
    const [renewalSuccess, setRenewalSuccess] = useState("");
    const [historyVersion, setHistoryVersion] = useState(0);

    const canManagePlan = currentRole === "OWNER";

    const loadSubscription = useCallback(
        async (signal?: AbortSignal) => {
            const response = await fetch(
                `/api/organizations/${organizationId}/subscription`,
                {
                    credentials: "same-origin",
                    cache: "no-store",
                    signal,
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.error || "Failed to load subscription."
                );
            }

            return data as SubscriptionSummary;
        },
        [organizationId]
    );

    useEffect(() => {
        const controller = new AbortController();

        async function fetchSubscription() {
            try {
                setLoading(true);
                setError("");
                setSummary(null);
                setPlanError("");
                setPlanSuccess("");
                setStatusError("");
                setStatusSuccess("");

                const latest = await loadSubscription(
                    controller.signal
                );

                if (!controller.signal.aborted) {
                    setSummary(latest);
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
    }, [loadSubscription]);

    async function handleChangePlan(
        targetPlan: SubscriptionPlan
    ) {
        if (
            !summary ||
            !canManagePlan ||
            changingPlan !== null ||
            changingStatus ||
            summary.subscription.status !== "ACTIVE" ||
            summary.subscription.plan === targetPlan
        ) {
            return;
        }

        const targetDefinition = plans.find(
            (item) => item.plan === targetPlan
        );

        if (!targetDefinition) return;

        const conflicts = getPlanConflicts(
            summary,
            targetDefinition
        );

        if (conflicts.length > 0) {
            setPlanError(
                `Cannot switch to ${targetPlan}: ${conflicts.join(" ")}`
            );
            setPlanSuccess("");
            return;
        }

        const confirmed = window.confirm(
            `Change your organization's simulated subscription ` +
            `from ${summary.subscription.plan} to ${targetPlan}? ` +
            `No payment will be processed.`
        );

        if (!confirmed) return;

        setChangingPlan(targetPlan);
        setPlanError("");
        setPlanSuccess("");

        try {
            const response = await fetch(
                `/api/organizations/${organizationId}/subscription/plan`,
                {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    credentials: "same-origin",
                    body: JSON.stringify({
                        plan: targetPlan,
                    }),
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.error || "Failed to change subscription plan."
                );
            }

            // Reload authoritative usage and limits from the API.
            const latest = await loadSubscription();

            setSummary(latest);
            setPlanSuccess(
                `Subscription changed to ${latest.subscription.plan} successfully.`
            );
        } catch (err) {
            setPlanError(
                err instanceof Error
                    ? err.message
                    : "Unable to update subscription."
            );

            // Refresh the display even if the update succeeded
            // but the subsequent summary request failed.
            try {
                setSummary(await loadSubscription());
            } catch {
                // Keep the last successfully loaded summary.
            }
        } finally {
            setChangingPlan(null);
        }
    }

    async function handleChangeStatus(
        targetStatus: SubscriptionStatus
    ) {
        if (
            !summary ||
            !canManagePlan ||
            changingStatus ||
            changingPlan !== null ||
            summary.subscription.status === targetStatus
        ) {
            return;
        }

        const isCancellation = targetStatus === "CANCELED";

        const confirmationMessage = isCancellation
            ? `Cancel the simulated subscription for "${summary.organization.name}"?\n\n` +
            "New projects, tasks, and invitations will be restricted. " +
            "Existing data will be preserved, and the subscription " +
            "can be reactivated later.\n\nNo payment is involved."
            : `Reactivate the simulated subscription for "${summary.organization.name}"?\n\n` +
            `The existing ${summary.subscription.plan} plan will be restored. ` +
            "No payment is involved.";

        if (!window.confirm(confirmationMessage)) {
            return;
        }

        setChangingStatus(true);
        setStatusError("");
        setStatusSuccess("");
        setPlanError("");
        setPlanSuccess("");

        try {
            const response = await fetch(
                `/api/organizations/${organizationId}/subscription/status`,
                {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    credentials: "same-origin",
                    body: JSON.stringify({
                        status: targetStatus,
                    }),
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.error || "Failed to update subscription status."
                );
            }

            // Reload the authoritative subscription summary.
            const latest = await loadSubscription();

            setSummary(latest);

            setStatusSuccess(
                latest.subscription.status === "CANCELED"
                    ? "Subscription canceled successfully. Existing data is preserved."
                    : "Subscription reactivated successfully."
            );
        } catch (err) {
            setStatusError(
                err instanceof Error
                    ? err.message
                    : "Unable to update subscription status."
            );

            try {
                setSummary(await loadSubscription());
            } catch {
                // Preserve the last successfully loaded summary.
            }
        } finally {
            setChangingStatus(false);
        }
    }

    async function handleRenewSubscription() {
        if (
            !summary ||
            !canManagePlan ||
            summary.subscription.plan === "FREE" ||
            renewing ||
            changingStatus ||
            changingPlan !== null
        ) {
            return;
        }

        const confirmed = window.confirm(
            `Renew the ${summary.subscription.plan} subscription ` +
            `for "${summary.organization.name}" for another 30 days?\n\n` +
            "This is a simulated renewal. No payment will be processed."
        );

        if (!confirmed) return;

        setRenewing(true);
        setRenewalError("");
        setRenewalSuccess("");

        try {
            const response = await fetch(
                `/api/organizations/${organizationId}/subscription/renew`,
                {
                    method: "POST",
                    credentials: "same-origin",
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.error || "Failed to renew subscription."
                );
            }

            const latest = await loadSubscription();

            setSummary(latest);
            setRenewalSuccess(
                "Subscription renewed successfully for another 30 days."
            );

            // Refresh the existing audit history component.
            setHistoryVersion((current) => current + 1);
        } catch (err) {
            setRenewalError(
                err instanceof Error
                    ? err.message
                    : "Unable to renew subscription."
            );

            try {
                setSummary(await loadSubscription());
            } catch {
                // Preserve the last successfully loaded summary.
            }
        } finally {
            setRenewing(false);
        }
    }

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

    const isPaidPlan = subscription.plan !== "FREE";

    const periodStart = subscription.currentPeriodStart;
    const periodEnd = subscription.currentPeriodEnd;

    const periodEndTime = periodEnd
        ? new Date(periodEnd).getTime()
        : null;

    const now = Date.now();

    const daysRemaining =
        periodEndTime !== null && Number.isFinite(periodEndTime)
            ? Math.max(
                0,
                Math.ceil(
                    (periodEndTime - now) / (24 * 60 * 60 * 1000)
                )
            )
            : null;

    const renewalRequired =
        isPaidPlan &&
        !subscription.canUseResources &&
        (
            subscription.status === "EXPIRED" ||
            subscription.validityReason === "MISSING_PERIOD" ||
            subscription.validityReason === "INVALID_PERIOD" ||
            (
                subscription.status === "CANCELED" &&
                (
                    periodEndTime === null ||
                    !Number.isFinite(periodEndTime) ||
                    periodEndTime <= now
                )
            )
        );

    const memberLimitReached =
        usage.members.limit !== null &&
        usage.members.usedSeats >= usage.members.limit;

    return (
        <div className="space-y-8">
            <PageHeader
                eyebrow="Workspace subscription"
                title="Subscription"
                description={`View your plan and resource usage for ${organization.name}.`}
            />

            {/* Current subscription */}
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
                            Subscription started{" "}
                            {formatDate(subscription.startedAt)}
                        </p>
                    </div>

                    <span
                        className={`inline-flex w-fit items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${active
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700"
                            }`}
                    >
                        <span
                            className={`h-1.5 w-1.5 rounded-full ${active
                                ? "bg-emerald-500"
                                : "bg-amber-500"
                                }`}
                        />
                        {subscription.status === "ACTIVE"
                            ? "Active"
                            : subscription.status === "EXPIRED"
                                ? "Expired"
                                : "Canceled"}
                    </span>
                </div>

                <div className="border-t border-slate-100 bg-slate-50/70 px-6 py-4">
                    <p className="text-xs leading-5 text-slate-500">
                        This is a simulated subscription system.
                        Changing plans does not involve real payments.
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

            {/* Subscription period and renewal */}
            <section className="ui-panel p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h2 className="text-base font-semibold text-slate-900">
                            Subscription period
                        </h2>

                        <p className="mt-1 text-sm text-slate-500">
                            {isPaidPlan
                                ? "View your simulated subscription period and renewal details."
                                : "Your FREE subscription does not expire."}
                        </p>
                    </div>

                    <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                        {isPaidPlan ? "30-day period" : "No expiration"}
                    </span>
                </div>

                {isPaidPlan && (
                    <>
                        <div className="mt-6 grid gap-4 sm:grid-cols-3">
                            <div className="rounded-xl bg-slate-50 p-4">
                                <p className="text-xs text-slate-500">
                                    Period started
                                </p>
                                <p className="mt-2 text-sm font-semibold text-slate-900">
                                    {periodStart
                                        ? formatDate(periodStart)
                                        : "Not configured"}
                                </p>
                            </div>

                            <div className="rounded-xl bg-slate-50 p-4">
                                <p className="text-xs text-slate-500">
                                    Period ends
                                </p>
                                <p className="mt-2 text-sm font-semibold text-slate-900">
                                    {periodEnd
                                        ? formatDate(periodEnd)
                                        : "Not configured"}
                                </p>
                            </div>

                            <div className="rounded-xl bg-slate-50 p-4">
                                <p className="text-xs text-slate-500">
                                    Time remaining
                                </p>
                                <p className="mt-2 text-sm font-semibold text-slate-900">
                                    {subscription.canUseResources &&
                                        daysRemaining !== null
                                        ? `${daysRemaining} days`
                                        : "Unavailable"}
                                </p>
                            </div>
                        </div>

                        {renewalRequired && (
                            <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
                                <p className="text-sm font-semibold text-amber-900">
                                    Subscription renewal required
                                </p>

                                <p className="mt-2 text-sm leading-6 text-amber-800">
                                    Your paid subscription period has ended or
                                    is invalid. Renew to start a new 30-day
                                    period and restore subscription-dependent
                                    operations.
                                </p>

                                {canManagePlan ? (
                                    <button
                                        type="button"
                                        onClick={handleRenewSubscription}
                                        disabled={
                                            renewing ||
                                            changingStatus ||
                                            changingPlan !== null
                                        }
                                        className="mt-4 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        {renewing
                                            ? "Renewing subscription..."
                                            : "Renew subscription"}
                                    </button>
                                ) : (
                                    <p className="mt-3 text-xs font-medium text-amber-900">
                                        Only the organization owner can renew.
                                    </p>
                                )}
                            </div>
                        )}
                    </>
                )}

                {renewalError && (
                    <div className="mt-5">
                        <Notice error>{renewalError}</Notice>
                    </div>
                )}

                {renewalSuccess && (
                    <div className="mt-5">
                        <Notice>{renewalSuccess}</Notice>
                    </div>
                )}
            </section>

            {/* Subscription lifecycle management */}
            <section className="ui-panel p-6">
                <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
                    <div className="max-w-xl">
                        <h2 className="text-base font-semibold text-slate-900">
                            Subscription lifecycle
                        </h2>

                        <p className="mt-2 text-sm leading-6 text-slate-500">
                            {active
                                ? "You can cancel this simulated subscription at any time. Existing organization data will be preserved."
                                : "This subscription is currently canceled. Reactivate it to restore access to subscription-dependent operations."}
                        </p>

                        <p className="mt-2 text-xs text-slate-400">
                            Subscription cancellation and reactivation do
                            not involve real payments.
                        </p>
                    </div>

                    {canManagePlan && subscription.status !== "EXPIRED" ? (
                        <button
                            type="button"
                            onClick={() =>
                                handleChangeStatus(
                                    active ? "CANCELED" : "ACTIVE"
                                )
                            }
                            disabled={
                                changingStatus ||
                                changingPlan !== null
                            }
                            className={`inline-flex shrink-0 items-center justify-center rounded-lg border px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${active
                                ? "border-red-200 bg-white text-red-700 hover:bg-red-50"
                                : "border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700"
                                }`}
                        >
                            {changingStatus
                                ? "Updating subscription..."
                                : active
                                    ? "Cancel subscription"
                                    : "Reactivate subscription"}
                        </button>
                    ) : (
                        <span className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-medium text-slate-500">
                            Owner only
                        </span>
                    )}
                </div>

                {statusError && (
                    <div className="mt-5">
                        <Notice error>{statusError}</Notice>
                    </div>
                )}

                {statusSuccess && (
                    <div className="mt-5">
                        <Notice>{statusSuccess}</Notice>
                    </div>
                )}
            </section>

            {/* Subscription plan selection */}
            <section className="space-y-4">
                <div>
                    <h2 className="text-base font-semibold text-slate-900">
                        Available plans
                    </h2>

                    <p className="mt-1 text-sm text-slate-500">
                        Compare subscription limits and select the
                        plan that fits your organization.
                    </p>
                </div>

                {planError && (
                    <Notice error>{planError}</Notice>
                )}

                {planSuccess && (
                    <Notice>{planSuccess}</Notice>
                )}

                <div className="grid gap-4 lg:grid-cols-3">
                    {plans.map((plan) => {
                        const isCurrent =
                            subscription.plan === plan.plan;

                        const conflicts = getPlanConflicts(
                            summary,
                            plan
                        );

                        const incompatible =
                            conflicts.length > 0;

                        const disabled =
                            !canManagePlan ||
                            !active ||
                            isCurrent ||
                            changingPlan !== null ||
                            changingStatus ||
                            incompatible;

                        return (
                            <div
                                key={plan.plan}
                                className={`ui-panel flex flex-col p-6 ${isCurrent
                                    ? "border-indigo-300 ring-1 ring-indigo-200"
                                    : ""
                                    }`}
                            >
                                <div className="flex items-center justify-between gap-3">
                                    <h3 className="text-xl font-semibold text-slate-900">
                                        {plan.plan}
                                    </h3>

                                    {isCurrent && (
                                        <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700">
                                            Current
                                        </span>
                                    )}
                                </div>

                                <p className="mt-3 min-h-10 text-sm leading-5 text-slate-500">
                                    {plan.description}
                                </p>

                                <div className="mt-5 space-y-3 border-t border-slate-100 pt-5">
                                    <div className="flex justify-between gap-3 text-sm">
                                        <span className="text-slate-500">
                                            Projects
                                        </span>
                                        <span className="font-medium text-slate-800">
                                            {formatLimit(plan.maxProjects)}
                                        </span>
                                    </div>

                                    <div className="flex justify-between gap-3 text-sm">
                                        <span className="text-slate-500">
                                            Member seats
                                        </span>
                                        <span className="font-medium text-slate-800">
                                            {formatLimit(plan.maxMembers)}
                                        </span>
                                    </div>

                                    <div className="flex justify-between gap-3 text-sm">
                                        <span className="text-slate-500">
                                            Tasks / project
                                        </span>
                                        <span className="font-medium text-slate-800">
                                            {formatLimit(plan.maxTasks)}
                                        </span>
                                    </div>
                                </div>

                                {incompatible && !isCurrent && (
                                    <p className="mt-4 text-xs leading-5 text-amber-700">
                                        Your current resource usage exceeds
                                        this plan's limits.
                                    </p>
                                )}

                                <div className="mt-auto pt-6">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            handleChangePlan(plan.plan)
                                        }
                                        disabled={disabled}
                                        className={`w-full rounded-lg px-4 py-2.5 text-sm font-semibold transition ${isCurrent
                                            ? "bg-indigo-50 text-indigo-700"
                                            : "bg-[#202054] text-white hover:bg-[#29296b]"
                                            } disabled:cursor-not-allowed disabled:opacity-50`}
                                    >
                                        {isCurrent
                                            ? "Current plan"
                                            : changingPlan === plan.plan
                                                ? "Changing plan..."
                                                : incompatible
                                                    ? "Limit exceeded"
                                                    : !canManagePlan
                                                        ? "Owner only"
                                                        : !active
                                                            ? "Subscription inactive"
                                                            : `Select ${plan.plan}`}
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>

                {!canManagePlan && (
                    <p className="text-xs text-slate-500">
                        Only the organization owner can change
                        its subscription plan.
                    </p>
                )}
            </section>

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
                            Project task usage will appear here once
                            a project is created.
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
                                        aria-valuemax={
                                            project.maxTasks ?? undefined
                                        }
                                        aria-valuenow={
                                            project.maxTasks === null
                                                ? undefined
                                                : project.currentTasks
                                        }
                                        className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"
                                    >
                                        <div
                                            className={`h-full rounded-full ${atLimit
                                                ? "bg-amber-500"
                                                : "bg-indigo-600"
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
                                        className={`mt-2 text-xs ${atLimit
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

            {/* Subscription audit history — OWNER only */}
            {canManagePlan && (
                <SubscriptionHistory
                    key={`${organizationId}-${historyVersion}`}
                    organizationId={organizationId}
                />
            )}

            <div className="flex items-center gap-2 text-xs text-slate-500">
                <Icon name="lock" className="h-4 w-4" />
                Subscription usage is scoped to your organization.
            </div>
        </div>
    );
}
