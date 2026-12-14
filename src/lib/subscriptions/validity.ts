
import type {
  SubscriptionPlan,
  SubscriptionStatus,
} from "@/generated/prisma/enums";

export type SubscriptionValidityInput = {
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
};

export type SubscriptionValidityResult = {
  canUseResources: boolean;
  effectiveStatus: SubscriptionStatus;
  reason:
    | "CANCELED"
    | "EXPIRED"
    | "MISSING_PERIOD"
    | "INVALID_PERIOD"
    | null;
};

export function checkSubscriptionValidity(
  subscription: SubscriptionValidityInput,
  now: Date = new Date()
): SubscriptionValidityResult {
  // Explicitly canceled subscriptions remain canceled.
  if (subscription.status === "CANCELED") {
    return {
      canUseResources: false,
      effectiveStatus: "CANCELED",
      reason: "CANCELED",
    };
  }

  // Already expired subscriptions cannot use resources.
  if (subscription.status === "EXPIRED") {
    return {
      canUseResources: false,
      effectiveStatus: "EXPIRED",
      reason: "EXPIRED",
    };
  }

  // FREE subscriptions never expire.
  if (subscription.plan === "FREE") {
    return {
      canUseResources: true,
      effectiveStatus: "ACTIVE",
      reason: null,
    };
  }

  // Paid subscriptions must have a subscription period.
  const start = subscription.currentPeriodStart;
  const end = subscription.currentPeriodEnd;

  if (!start || !end) {
    return {
      canUseResources: false,
      effectiveStatus: "ACTIVE",
      reason: "MISSING_PERIOD",
    };
  }

  // Reject invalid or future-starting periods.
  if (
    !Number.isFinite(start.getTime()) ||
    !Number.isFinite(end.getTime()) ||
    end <= start ||
    start > now
  ) {
    return {
      canUseResources: false,
      effectiveStatus: "ACTIVE",
      reason: "INVALID_PERIOD",
    };
  }

  // Treat the subscription as expired immediately
  // when the current period has ended.
  if (end <= now) {
    return {
      canUseResources: false,
      effectiveStatus: "EXPIRED",
      reason: "EXPIRED",
    };
  }

  return {
    canUseResources: true,
    effectiveStatus: "ACTIVE",
    reason: null,
  };
}
