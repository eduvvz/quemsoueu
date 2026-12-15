import {
  createContext,
  PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { JsonType } from "@posthog/core";

import {
  loadMonetizationState,
  saveMonetizationState,
} from "@/lib/monetization-storage";
import { getPostHogClient } from "@/lib/posthog";

export const monetizationConfig = {
  free: {
    sessionRoundsPerAd: 5,
    rewardedAdCooldownMs: 3 * 60 * 1000,
    adsBeforePaywall: 2,
  },
  // Between-round interruptions (interstitial / post-round paywall). Defaults can be
  // overridden without a new build through the JSON payload of the PostHog feature
  // flag `interruptionsFlagKey`.
  interruptions: {
    // Completed rounds (persisted, across launches) before any interruption.
    minRoundsBeforeInterruptions: 3,
    // Completed rounds since the last interstitial before the next one.
    interstitialEveryRounds: 2,
    // Minimum time between two interstitials, persisted across launches.
    interstitialMinIntervalMs: 3 * 60 * 1000,
    // Post-round paywalls per app session (process lifetime).
    postRoundPaywallsPerSession: 1,
  },
  pricing: {
    pass24h: 9.9,
    lifetime: 99.9,
    currency: "BRL",
  },
  pass: {
    durationMs: 24 * 60 * 60 * 1000,
  },
} as const;

export const interruptionsFlagKey = "monetization-interruptions";

type InterruptionRules = {
  minRoundsBeforeInterruptions: number;
  interstitialEveryRounds: number;
  interstitialMinIntervalMs: number;
  postRoundPaywallsPerSession: number;
};

const defaultInterruptionRules: InterruptionRules = {
  ...monetizationConfig.interruptions,
};

function readInterruptionRules(payload: unknown): InterruptionRules {
  if (typeof payload !== "object" || payload === null) {
    return defaultInterruptionRules;
  }

  const overrides = payload as Record<string, unknown>;
  const pick = (key: keyof InterruptionRules) => {
    const value = overrides[key];

    return typeof value === "number" && Number.isFinite(value) && value >= 0
      ? value
      : defaultInterruptionRules[key];
  };

  return {
    minRoundsBeforeInterruptions: pick("minRoundsBeforeInterruptions"),
    interstitialEveryRounds: Math.max(1, pick("interstitialEveryRounds")),
    interstitialMinIntervalMs: pick("interstitialMinIntervalMs"),
    postRoundPaywallsPerSession: pick("postRoundPaywallsPerSession"),
  };
}

/**
 * Sends $feature_flag_called for the interruptions flag, so an experiment on it counts
 * exposures. getFeatureFlagPayload() never sends it. The SDK reports it once per flag
 * value per session, so calling this on every decision is cheap.
 */
function reportInterruptionsExposure() {
  try {
    getPostHogClient().getFeatureFlag(interruptionsFlagKey);
  } catch {
    // Analytics only: never block the game on it.
  }
}

function getRemoteInterruptionRules() {
  try {
    return readInterruptionRules(
      getPostHogClient().getFeatureFlagPayload(interruptionsFlagKey),
    );
  } catch {
    return defaultInterruptionRules;
  }
}

export type MonetizationEventName =
  | "ad_watched"
  | "category_unlocked_by_ad"
  | "interstitial_ad_requested"
  | "interstitial_ad_shown"
  | "interstitial_ad_skipped"
  | "paywall_viewed"
  | "pass_24h_clicked"
  | "lifetime_clicked"
  | "purchase_completed";

export type PremiumType = "lifetime" | "pass_24h" | "none";

type UnlockState = "free" | "ad_session" | "pass_24h" | "lifetime" | "locked";

type AdSessionUnlock = {
  roundsRemaining: number;
};

type PaywallTrigger = "home" | "locked_category" | "post_round" | "ads_watched";

type MonetizationContextValue = {
  adCooldownRemainingMs: number;
  adSessionUnlocks: Record<string, AdSessionUnlock>;
  hasActivePass: boolean;
  isPremiumUser: boolean;
  lifetimeUnlocked: boolean;
  passExpiresAt: number | null;
  premiumType: PremiumType;
  rewardedAdsWatched: number;
  roundsPlayed: number;
  trackMonetizationEvent: (
    eventName: MonetizationEventName,
    payload?: Record<string, JsonType>,
  ) => void;
  canWatchRewardedAd: () => boolean;
  getCategoryUnlockState: (
    categoryId: string,
    requiresUnlock: boolean,
  ) => UnlockState;
  isCategoryUnlocked: (categoryId: string, requiresUnlock: boolean) => boolean;
  /** Records a finished round and returns the new total of completed rounds. */
  markRoundCompleted: (categoryIds: string[]) => number;
  markInterstitialShown: () => void;
  markPostRoundPaywallShown: () => void;
  shouldShowInterstitialAd: () => boolean;
  shouldShowPostRoundPaywall: (completedRounds: number) => boolean;
  shouldShowPaywall: (trigger: PaywallTrigger) => boolean;
  watchAdToUnlockSession: (categoryId: string) => boolean;
  unlock24hPass: () => void;
  setLifetimeEntitlementActive: (active: boolean) => void;
  syncPass24hPurchaseFromStore: (purchasedAt: number | null) => void;
};

const MonetizationContext = createContext<MonetizationContextValue | null>(
  null,
);

function now() {
  return Date.now();
}

function isTimestampActive(timestamp: number | null) {
  return timestamp !== null && timestamp > now();
}

// setTimeout overflows above ~24.8 days; the pass lasts 24h so this only guards bad data.
const MAX_TIMEOUT_MS = 2_147_483_647;

export function MonetizationProvider({ children }: PropsWithChildren) {
  // The 24h pass is a consumable, so nothing but this saved state (and the
  // RevenueCat transaction date, see syncPass24hPurchaseFromStore) remembers it
  // after the app is closed. Frequency limits are saved too so they don't reset
  // on every launch.
  const [initialState] = useState(loadMonetizationState);
  const [passExpiresAt, setPassExpiresAt] = useState<number | null>(
    initialState.passExpiresAt,
  );
  const [lifetimeUnlocked, setLifetimeUnlocked] = useState(false);
  const [adSessionUnlocks, setAdSessionUnlocks] = useState<
    Record<string, AdSessionUnlock>
  >(initialState.adSessionUnlocks);
  const [lastRewardedAdAt, setLastRewardedAdAt] = useState<number | null>(
    initialState.lastRewardedAdAt,
  );
  const [rewardedAdsWatched, setRewardedAdsWatched] = useState(
    initialState.rewardedAdsWatched,
  );
  const [roundsPlayed, setRoundsPlayed] = useState(initialState.roundsPlayed);
  const [lastInterstitialAt, setLastInterstitialAt] = useState<number | null>(
    initialState.lastInterstitialAt,
  );
  const [roundsPlayedAtLastInterstitial, setRoundsPlayedAtLastInterstitial] =
    useState(initialState.roundsPlayedAtLastInterstitial);
  // Lives as long as the app process, so "Nova partida" doesn't reset it.
  const [postRoundPaywallsThisSession, setPostRoundPaywallsThisSession] =
    useState(0);
  const [interruptionRules, setInterruptionRules] = useState(
    getRemoteInterruptionRules,
  );
  const [cooldownTick, setCooldownTick] = useState(0);

  const hasActivePass = isTimestampActive(passExpiresAt);
  const isPremiumUser = hasActivePass || lifetimeUnlocked;
  void cooldownTick;
  const adCooldownRemainingMs = Math.max(
    0,
    (lastRewardedAdAt ?? 0) +
      monetizationConfig.free.rewardedAdCooldownMs -
      now(),
  );

  useEffect(() => {
    if (adCooldownRemainingMs === 0) {
      return;
    }

    const timer = setInterval(() => {
      setCooldownTick((current) => current + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, [adCooldownRemainingMs]);

  useEffect(() => {
    return getPostHogClient().onFeatureFlags(() => {
      setInterruptionRules(getRemoteInterruptionRules());
    });
  }, []);

  useEffect(() => {
    saveMonetizationState({
      passExpiresAt,
      lastRewardedAdAt,
      adSessionUnlocks,
      rewardedAdsWatched,
      roundsPlayed,
      lastInterstitialAt,
      roundsPlayedAtLastInterstitial,
    });
  }, [
    adSessionUnlocks,
    lastInterstitialAt,
    lastRewardedAdAt,
    passExpiresAt,
    rewardedAdsWatched,
    roundsPlayed,
    roundsPlayedAtLastInterstitial,
  ]);

  // Re-render when the pass runs out so it expires on its own, even offline.
  useEffect(() => {
    if (!hasActivePass || passExpiresAt === null) {
      return;
    }

    const timer = setTimeout(
      () => setCooldownTick((current) => current + 1),
      Math.min(passExpiresAt - now() + 50, MAX_TIMEOUT_MS),
    );

    return () => clearTimeout(timer);
  }, [hasActivePass, passExpiresAt]);

  const premiumType: PremiumType = lifetimeUnlocked
    ? "lifetime"
    : hasActivePass
      ? "pass_24h"
      : "none";

  // Super properties: every event says whether the player was premium at the time.
  // The person properties ($set) are written by RevenueCatEntitlementBridge once the
  // store state is known, so a lifetime buyer isn't flagged "none" on every launch.
  useEffect(() => {
    void getPostHogClient().register({
      has_active_pass: hasActivePass,
      is_premium: isPremiumUser,
      premium_type: premiumType,
    });
  }, [hasActivePass, isPremiumUser, premiumType]);

  const value = useMemo<MonetizationContextValue>(
    () => ({
      adCooldownRemainingMs,
      adSessionUnlocks,
      hasActivePass,
      isPremiumUser,
      lifetimeUnlocked,
      passExpiresAt,
      premiumType,
      rewardedAdsWatched,
      roundsPlayed,
      trackMonetizationEvent: (eventName, payload = {}) => {
        getPostHogClient().capture(eventName, payload);
      },
      canWatchRewardedAd: () => adCooldownRemainingMs === 0 && !isPremiumUser,
      getCategoryUnlockState: (categoryId, requiresUnlock) => {
        if (!requiresUnlock) {
          return "free";
        }

        if (lifetimeUnlocked) {
          return "lifetime";
        }

        if (hasActivePass) {
          return "pass_24h";
        }

        if ((adSessionUnlocks[categoryId]?.roundsRemaining ?? 0) > 0) {
          return "ad_session";
        }

        return "locked";
      },
      isCategoryUnlocked: (categoryId, requiresUnlock) => {
        if (!requiresUnlock || isPremiumUser) {
          return true;
        }

        return (adSessionUnlocks[categoryId]?.roundsRemaining ?? 0) > 0;
      },
      markRoundCompleted: (categoryIds) => {
        setRoundsPlayed((current) => current + 1);
        setAdSessionUnlocks((current) => {
          const next = { ...current };

          categoryIds.forEach((categoryId) => {
            const unlock = next[categoryId];

            if (!unlock) {
              return;
            }

            const roundsRemaining = unlock.roundsRemaining - 1;

            if (roundsRemaining <= 0) {
              delete next[categoryId];
              return;
            }

            next[categoryId] = { roundsRemaining };
          });

          return next;
        });

        return roundsPlayed + 1;
      },
      markInterstitialShown: () => {
        setLastInterstitialAt(now());
        setRoundsPlayedAtLastInterstitial(roundsPlayed);
      },
      markPostRoundPaywallShown: () => {
        setPostRoundPaywallsThisSession((current) => current + 1);
      },
      shouldShowInterstitialAd: () => {
        if (isPremiumUser) {
          return false;
        }

        // Exposure only for players these rules can interrupt (premium never sees ads).
        reportInterruptionsExposure();

        if (
          roundsPlayed < interruptionRules.minRoundsBeforeInterruptions
        ) {
          return false;
        }

        if (
          roundsPlayed - roundsPlayedAtLastInterstitial <
          interruptionRules.interstitialEveryRounds
        ) {
          return false;
        }

        return (
          lastInterstitialAt === null ||
          now() - lastInterstitialAt >=
            interruptionRules.interstitialMinIntervalMs
        );
      },
      shouldShowPostRoundPaywall: (completedRounds) => {
        if (!isPremiumUser) {
          reportInterruptionsExposure();
        }

        return (
          !isPremiumUser &&
          completedRounds >= interruptionRules.minRoundsBeforeInterruptions &&
          postRoundPaywallsThisSession <
            interruptionRules.postRoundPaywallsPerSession
        );
      },
      shouldShowPaywall: (trigger) => {
        if (isPremiumUser) {
          return false;
        }

        if (trigger === "locked_category") {
          return true;
        }

        if (trigger === "ads_watched") {
          return rewardedAdsWatched >= monetizationConfig.free.adsBeforePaywall;
        }

        if (trigger === "post_round") {
          reportInterruptionsExposure();

          return (
            roundsPlayed >= interruptionRules.minRoundsBeforeInterruptions &&
            postRoundPaywallsThisSession <
              interruptionRules.postRoundPaywallsPerSession
          );
        }

        return trigger === "home";
      },
      watchAdToUnlockSession: (categoryId) => {
        if (adCooldownRemainingMs > 0 || isPremiumUser) {
          return false;
        }

        setLastRewardedAdAt(now());
        setRewardedAdsWatched((current) => current + 1);
        setAdSessionUnlocks((current) => ({
          ...current,
          [categoryId]: {
            roundsRemaining: monetizationConfig.free.sessionRoundsPerAd,
          },
        }));

        getPostHogClient().capture("rewarded_ad_watched", { category_id: categoryId });
        getPostHogClient().capture("category_unlocked_by_ad", {
          category_id: categoryId,
          rounds: monetizationConfig.free.sessionRoundsPerAd,
        });

        return true;
      },
      // purchase_completed (with the real store price) is tracked in lib/revenuecat.
      unlock24hPass: () => {
        setPassExpiresAt(now() + monetizationConfig.pass.durationMs);
      },
      setLifetimeEntitlementActive: (active) => {
        setLifetimeUnlocked(active);
      },
      syncPass24hPurchaseFromStore: (purchasedAt) => {
        if (purchasedAt === null) {
          return;
        }

        const storeExpiresAt = purchasedAt + monetizationConfig.pass.durationMs;

        // Never shorten a pass that is already saved locally (e.g. RevenueCat
        // unreachable or a purchase it hasn't synced yet); only extend it.
        setPassExpiresAt((current) =>
          current !== null && current >= storeExpiresAt
            ? current
            : storeExpiresAt,
        );
      },
    }),
    [
      adCooldownRemainingMs,
      adSessionUnlocks,
      hasActivePass,
      interruptionRules,
      isPremiumUser,
      lastInterstitialAt,
      lifetimeUnlocked,
      passExpiresAt,
      postRoundPaywallsThisSession,
      premiumType,
      rewardedAdsWatched,
      roundsPlayed,
      roundsPlayedAtLastInterstitial,
    ],
  );

  return (
    <MonetizationContext.Provider value={value}>
      {children}
    </MonetizationContext.Provider>
  );
}

export function useMonetization() {
  const context = useContext(MonetizationContext);

  if (!context) {
    throw new Error("useMonetization must be used inside MonetizationProvider");
  }

  return context;
}
