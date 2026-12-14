
"use client";

import { useEffect, useState } from "react";


type AuditAction =
  | "PLAN_CHANGED"
  | "STATUS_CHANGED"
  | "EXPIRED"
  | "RENEWED";

type SubscriptionPlan = "FREE" | "PRO" | "BUSINESS";

type SubscriptionStatus =
  | "ACTIVE"
  | "CANCELED"
  | "EXPIRED";

type AuditRecord = {
  id: string;
  action: AuditAction;
  previousPlan: SubscriptionPlan;
  newPlan: SubscriptionPlan;
  previousStatus: SubscriptionStatus;
  newStatus: SubscriptionStatus;
  createdAt: string;
  actor: {
    id: string;
    name: string;
    email: string;
  } | null;
};

type HistoryResponse = {
  success: boolean;
  history: AuditRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
};

type Props = {
  organizationId: string;
};

const PAGE_SIZE = 5;

function formatEventDate(value: string) {
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function getEventTitle(record: AuditRecord) {
  if (record.action === "EXPIRED") {
    return "Subscription expired";
  }

  if (record.action === "RENEWED") {
    return "Subscription renewed";
  }

  if (record.action === "STATUS_CHANGED") {
    return record.newStatus === "ACTIVE"
      ? "Subscription reactivated"
      : record.newStatus === "CANCELED"
        ? "Subscription canceled"
        : "Subscription status changed";
  }

  const ranking: Record<SubscriptionPlan, number> = {
    FREE: 0,
    PRO: 1,
    BUSINESS: 2,
  };

  return ranking[record.newPlan] > ranking[record.previousPlan]
    ? "Plan upgraded"
    : "Plan downgraded";
}

function getEventDescription(record: AuditRecord) {
  if (record.action === "EXPIRED") {
    return `${record.previousStatus} → ${record.newStatus}`;
  }

  if (record.action === "RENEWED") {
    return `${record.newPlan} plan · New 30-day period`;
  }

  if (record.action === "STATUS_CHANGED") {
    return `${record.previousStatus} → ${record.newStatus}`;
  }

  return `${record.previousPlan} → ${record.newPlan}`;
}

export default function SubscriptionHistory({
  organizationId,
}: Props) {
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState<AuditRecord[]>([]);
  const [pagination, setPagination] =
    useState<HistoryResponse["pagination"] | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadHistory() {
      setLoading(true);
      setError("");
      setHistory([]);
      setPagination(null);

      try {
        const response = await fetch(
          `/api/organizations/${organizationId}/subscription/history?page=${page}&limit=${PAGE_SIZE}`,
          {
            credentials: "same-origin",
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || "Failed to load subscription history."
          );
        }

        if (!controller.signal.aborted) {
          const result = data as HistoryResponse;

          setHistory(result.history);
          setPagination(result.pagination);
        }
      } catch (err) {
        if (controller.signal.aborted) return;

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load subscription history."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadHistory();

    return () => controller.abort();
  }, [organizationId, page]);

  return (
    <section className="ui-panel overflow-hidden">
      <div className="border-b border-slate-100 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Subscription history
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Review subscription changes and who made them.
            </p>
          </div>

          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            Owner only
          </span>
        </div>
      </div>

      <div className="p-6">
        {loading ? (
          <div
            role="status"
            className="py-8 text-center text-sm text-slate-500"
          >
            Loading subscription history...
          </div>
        ) : error ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        ) : history.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              No subscription changes yet
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Subscription activity will appear here after
              the first plan or status change.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {history.map((record) => (
              <article
                key={record.id}
                className="flex flex-col gap-3 py-5 first:pt-0 last:pb-0 sm:flex-row sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-800">
                      {getEventTitle(record)}
                    </h3>

                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">

                      {record.action === "PLAN_CHANGED"
                        ? "Plan"
                        : record.action === "STATUS_CHANGED"
                          ? "Status"
                          : record.action === "EXPIRED"
                            ? "Expiration"
                            : "Renewal"}
                    </span>
                  </div>

                  <p className="mt-2 text-sm font-medium text-indigo-700">
                    {getEventDescription(record)}
                  </p>

                  <p className="mt-2 text-xs text-slate-500">
                    Changed by{" "}
                    <span className="font-medium text-slate-700">
                      {record.actor?.name ??
                        (record.action === "EXPIRED"
                          ? "System"
                          : "Deleted user")}
                    </span>
                  </p>

                  {record.actor && (
                    <p className="mt-0.5 break-all text-xs text-slate-400">
                      {record.actor.email}
                    </p>
                  )}
                </div>

                <time
                  dateTime={record.createdAt}
                  className="shrink-0 text-xs text-slate-400"
                >
                  {formatEventDate(record.createdAt)}
                </time>
              </article>
            ))}
          </div>
        )}

        {!loading && !error && pagination && pagination.total > 0 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
            <p className="text-xs text-slate-500">
              Page {pagination.page} of {pagination.totalPages}
              {" · "}
              {pagination.total} total events
            </p>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPage((current) => current - 1)}
                disabled={!pagination.hasPreviousPage}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Previous
              </button>

              <button
                type="button"
                onClick={() => setPage((current) => current + 1)}
                disabled={!pagination.hasNextPage}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
