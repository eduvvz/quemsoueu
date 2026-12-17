import Constants, { ExecutionEnvironment } from 'expo-constants';
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import Purchases, {
  CustomerInfo,
  LOG_LEVEL,
  PRODUCT_CATEGORY,
  PurchasesOfferings,
  PurchasesPackage,
} from 'react-native-purchases';
import RevenueCatUI, { PAYWALL_RESULT } from 'react-native-purchases-ui';

import { getPostHogClient } from '@/lib/posthog';

const extra = Constants.expoConfig?.extra ?? {};

/**
 * Store product ids differ per platform: Google Play only accepts lowercase ids, so the
 * App Store ids (e.g. "Lifetime") can't be reused there. Falls back to the shared id.
 */
function getStoreProductId(androidProductId: unknown, sharedProductId: unknown) {
  const productId = Platform.OS === 'android' ? androidProductId ?? sharedProductId : sharedProductId;

  return (productId as string | undefined) ?? '';
}

export const revenueCatConfig = {
  apiKey: Platform.select<string | undefined>({
    android: extra.revenueCatAndroidApiKey as string | undefined,
    ios: extra.revenueCatIosApiKey as string | undefined,
  }),
  entitlementId: (extra.revenueCatEntitlementId as string | undefined) ?? 'default',
  offeringId: (extra.revenueCatOfferingId as string | undefined) ?? 'default',
  products: {
    consumable: {
      packageId: (extra.revenueCatConsumablePackageId as string | undefined) ?? '',
      productId: getStoreProductId(
        extra.revenueCatAndroidConsumableProductId,
        extra.revenueCatConsumableProductId
      ),
    },
    lifetime: {
      packageId: (extra.revenueCatLifetimePackageId as string | undefined) ?? '',
      productId: getStoreProductId(
        extra.revenueCatAndroidLifetimeProductId,
        extra.revenueCatLifetimeProductId
      ),
    },
  },
} as const;

/**
 * Google Play can report one-time products as "<productId>:<purchaseOptionId>",
 * so a configured id also matches its suffixed form.
 */
function matchesProductId(storeProductId: string | null | undefined, productId: string) {
  if (!storeProductId || !productId) {
    return false;
  }

  return storeProductId === productId || storeProductId.startsWith(`${productId}:`);
}

type PurchaseResult = {
  customerInfo: CustomerInfo | null;
  success: boolean;
};

/** App-level product name used in analytics, independent of store product ids. */
export type PurchaseProductKey = 'pass_24h' | 'lifetime';

/** Where the purchase started (paywall trigger), for funnel breakdowns. */
export type PurchaseTrigger = 'home' | 'locked_category' | 'post_round' | 'unknown';

function getPurchaseErrorDetails(error: unknown) {
  if (typeof error !== 'object' || error === null) {
    return { errorCode: 'unknown', errorMessage: String(error), userCancelled: false };
  }

  const userCancelled = 'userCancelled' in error && error.userCancelled === true;
  const errorCode =
    'code' in error && error.code !== undefined && error.code !== null
      ? String(error.code)
      : 'unknown';
  const errorMessage =
    'message' in error && typeof error.message === 'string' ? error.message : 'unknown error';

  return { errorCode, errorMessage, userCancelled };
}

type RevenueCatContextValue = {
  customerInfo: CustomerInfo | null;
  errorMessage: string | null;
  hasLifetimeAccess: boolean;
  isConfigured: boolean;
  isLoading: boolean;
  lastPass24hPurchaseAt: number | null;
  lifetimePriceString: string | null;
  offerings: PurchasesOfferings | null;
  pass24hPriceString: string | null;
  openCustomerCenter: () => Promise<void>;
  presentPaywall: (trigger?: PurchaseTrigger) => Promise<PAYWALL_RESULT | null>;
  presentPaywallIfNeeded: (trigger?: PurchaseTrigger) => Promise<PAYWALL_RESULT | null>;
  purchaseConsumable: (trigger?: PurchaseTrigger) => Promise<PurchaseResult>;
  purchaseLifetime: (trigger?: PurchaseTrigger) => Promise<PurchaseResult>;
  refreshCustomerInfo: () => Promise<CustomerInfo | null>;
  restorePurchases: () => Promise<CustomerInfo | null>;
};

const RevenueCatContext = createContext<RevenueCatContextValue | null>(null);

function isWeb() {
  return Platform.OS === 'web';
}

function isExpoGo() {
  return Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

function hasLifetimeProductAccess(customerInfo: CustomerInfo | null) {
  const activeEntitlement = customerInfo?.entitlements.active[revenueCatConfig.entitlementId];

  const lifetimeProductId = revenueCatConfig.products.lifetime.productId;

  if (matchesProductId(activeEntitlement?.productIdentifier, lifetimeProductId)) {
    return true;
  }

  return (
    customerInfo?.allPurchasedProductIdentifiers.some((identifier) =>
      matchesProductId(identifier, lifetimeProductId)
    ) ?? false
  );
}

/**
 * Latest purchase of the 24h pass consumable, from RevenueCat's transaction history.
 * Lets the pass survive a cold start and come back on another install of the same
 * RevenueCat customer, since consumables have no entitlement to check.
 */
function getLastPass24hPurchaseAt(customerInfo: CustomerInfo | null) {
  const productId = revenueCatConfig.products.consumable.productId;

  if (!customerInfo || !productId) {
    return null;
  }

  return customerInfo.nonSubscriptionTransactions.reduce<number | null>(
    (latest, transaction) => {
      if (!matchesProductId(transaction.productIdentifier, productId)) {
        return latest;
      }

      const purchasedAt = Date.parse(transaction.purchaseDate);

      if (Number.isNaN(purchasedAt)) {
        return latest;
      }

      return latest === null || purchasedAt > latest ? purchasedAt : latest;
    },
    null
  );
}

function getErrorMessage(error: unknown) {
  if (typeof error === 'object' && error !== null) {
    if ('userCancelled' in error && error.userCancelled) {
      return null;
    }

    if ('message' in error && typeof error.message === 'string') {
      return error.message;
    }
  }

  return 'Unable to complete the purchase. Please try again.';
}

async function buildOfferingsDiagnosticMessage() {
  const productIds = [
    revenueCatConfig.products.consumable.productId,
    revenueCatConfig.products.lifetime.productId,
  ].filter(Boolean);

  try {
    const [storefront, storeProducts] = await Promise.all([
      Purchases.getStorefront().catch(() => null),
      productIds.length > 0
        ? Purchases.getProducts(productIds, PRODUCT_CATEGORY.NON_SUBSCRIPTION)
        : Promise.resolve([]),
    ]);

    const resolvedProductIds = storeProducts.map((product) => product.identifier);
    const missingProductIds = productIds.filter(
      (productId) => !resolvedProductIds.includes(productId)
    );
    const storefrontCode =
      storefront?.countryCode ?? 'unknown storefront';
    const isAndroid = Platform.OS === 'android';
    const storeName = isAndroid ? 'Google Play' : 'App Store';
    const storeConsole = isAndroid ? 'Google Play Console' : 'App Store Connect';

    console.warn('[revenuecat] offerings diagnostic', {
      configuredOfferingId: revenueCatConfig.offeringId,
      configuredProductIds: productIds,
      missingProductIds,
      resolvedProductIds,
      storefront: storefront,
    });

    if (resolvedProductIds.length === 0) {
      return (
        `${storeName} did not return any products for "${productIds.join(', ')}" ` +
        `(${storefrontCode}). Check ${storeConsole} agreements, region availability, ` +
        (isAndroid
          ? 'and that the app was installed from a Play testing track.'
          : 'and wait for product propagation in TestFlight.')
      );
    }

    if (missingProductIds.length > 0) {
      return (
        `${storeName} only returned "${resolvedProductIds.join(', ')}". Missing "${missingProductIds.join(', ')}" ` +
        `for ${storefrontCode}. Check product availability and identifiers in ${storeConsole}.`
      );
    }

    return (
      `${storeName} products loaded (${resolvedProductIds.join(', ')}), but RevenueCat offering "${revenueCatConfig.offeringId}" ` +
      'still failed. Check the current offering packages and app assignment in RevenueCat.'
    );
  } catch (diagnosticError) {
    console.warn('[revenuecat] failed to build offerings diagnostic', diagnosticError);
    return null;
  }
}

function getProductKey(storeProductId: string): PurchaseProductKey | 'unknown' {
  if (matchesProductId(storeProductId, revenueCatConfig.products.consumable.productId)) {
    return 'pass_24h';
  }

  if (matchesProductId(storeProductId, revenueCatConfig.products.lifetime.productId)) {
    return 'lifetime';
  }

  return 'unknown';
}

/**
 * The RevenueCat paywall UI buys on its own, so purchase_completed is derived from the
 * transactions that appear in customer info between before and after it was shown.
 */
function trackNativePaywallPurchases(
  result: PAYWALL_RESULT,
  before: CustomerInfo | null,
  after: CustomerInfo | null,
  offerings: PurchasesOfferings | null,
  trigger: PurchaseTrigger,
  openedAt: number
) {
  if (result !== PAYWALL_RESULT.PURCHASED) {
    return;
  }

  const knownTransactionIds = new Set(
    before?.nonSubscriptionTransactions.map((transaction) => transaction.transactionIdentifier) ??
      []
  );
  // The date check also guards against `before` being unavailable, when every past
  // transaction would otherwise look new. A minute of slack covers clock skew.
  const newTransactions =
    after?.nonSubscriptionTransactions.filter(
      (transaction) =>
        !knownTransactionIds.has(transaction.transactionIdentifier) &&
        !(Date.parse(transaction.purchaseDate) < openedAt - 60_000)
    ) ?? [];

  if (newTransactions.length === 0) {
    // Purchased, but customer info didn't show which product: still count the conversion.
    getPostHogClient().capture('purchase_completed', {
      product_id: 'unknown',
      store_product_id: null,
      trigger,
      paywall: 'revenuecat_native',
      price: null,
      currency: null,
      price_string: null,
      revenue: null,
      transaction_id: null,
    });
    return;
  }

  for (const transaction of newTransactions) {
    const storePackage = findPackageByProductId(offerings, {
      packageId: '',
      productId: transaction.productIdentifier,
    });

    getPostHogClient().capture('purchase_completed', {
      product_id: getProductKey(transaction.productIdentifier),
      store_product_id: transaction.productIdentifier,
      trigger,
      paywall: 'revenuecat_native',
      price: storePackage?.product.price ?? null,
      currency: storePackage?.product.currencyCode ?? null,
      price_string: storePackage?.product.priceString ?? null,
      revenue: storePackage?.product.price ?? null,
      transaction_id: transaction.transactionIdentifier,
    });
  }
}

function findPackageByProductId(
  offerings: PurchasesOfferings | null,
  productConfig: {
    packageId: string;
    productId: string;
  }
): PurchasesPackage | null {
  const currentOffering =
    offerings?.all[revenueCatConfig.offeringId] ?? offerings?.current;

  if (!currentOffering) {
    return null;
  }

  return (
    currentOffering.availablePackages.find(
      (item) =>
        matchesProductId(item.product.identifier, productConfig.productId) ||
        item.identifier === productConfig.packageId
    ) ?? null
  );
}

export function RevenueCatProvider({ children }: PropsWithChildren) {
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isConfigured, setIsConfigured] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [offerings, setOfferings] = useState<PurchasesOfferings | null>(null);
  const hasLifetimeAccess = hasLifetimeProductAccess(customerInfo);
  const lastPass24hPurchaseAt = getLastPass24hPurchaseAt(customerInfo);
  const pass24hPackage = findPackageByProductId(
    offerings,
    revenueCatConfig.products.consumable
  );
  const lifetimePackage = findPackageByProductId(offerings, revenueCatConfig.products.lifetime);
  const pass24hPriceString = pass24hPackage?.product.priceString ?? null;
  const lifetimePriceString = lifetimePackage?.product.priceString ?? null;

  const refreshCustomerInfo = useCallback(async () => {
    if (isWeb() || !isConfigured) {
      return null;
    }

    try {
      const nextCustomerInfo = await Purchases.getCustomerInfo();
      setCustomerInfo(nextCustomerInfo);
      setErrorMessage(null);

      return nextCustomerInfo;
    } catch (error) {
      const message = getErrorMessage(error);

      if (message) {
        setErrorMessage(message);
        console.warn('[revenuecat] failed to refresh customer info', error);
      }

      return null;
    }
  }, [isConfigured]);

  const refreshOfferings = useCallback(async () => {
    if (isWeb() || !isConfigured) {
      return null;
    }

    try {
      const nextOfferings = await Purchases.getOfferings();
      setOfferings(nextOfferings);
      setErrorMessage(null);

      return nextOfferings;
    } catch (error) {
      const diagnosticMessage = await buildOfferingsDiagnosticMessage();
      const message = diagnosticMessage ?? getErrorMessage(error);

      if (message) {
        setErrorMessage(message);
        console.warn('[revenuecat] failed to fetch offerings', error);
      }

      return null;
    }
  }, [isConfigured]);

  useEffect(() => {
    if (isWeb()) {
      return;
    }

    if (isExpoGo()) {
      setErrorMessage('RevenueCat purchases require a development build, not Expo Go.');
      return;
    }

    if (!revenueCatConfig.apiKey) {
      setErrorMessage('RevenueCat API key not configured. Set it in your .env file.');
      return;
    }

    try {
      Purchases.setLogLevel(__DEV__ ? LOG_LEVEL.VERBOSE : LOG_LEVEL.WARN);
      Purchases.configure({
        apiKey: revenueCatConfig.apiKey,
        diagnosticsEnabled: true,
      });
      // Lets RevenueCat's PostHog integration attribute store revenue (purchases,
      // refunds) to the same PostHog person. Enable it in the RevenueCat dashboard.
      // getDistinctId() returns '' until PostHog has loaded its storage, so wait for it.
      void (async () => {
        const posthog = getPostHogClient();
        await posthog.ready();
        const distinctId = posthog.getDistinctId();

        if (!distinctId) {
          return;
        }

        await Purchases.setAttributes({ $posthogUserId: distinctId });
      })().catch((error) => {
        console.warn('[revenuecat] failed to set PostHog user id attribute', error);
      });
      setIsConfigured(true);
    } catch (error) {
      setIsConfigured(false);
      setErrorMessage(
        'RevenueCat native module is unavailable. Rebuild and reinstall the development client.'
      );
      console.warn('[revenuecat] failed to configure SDK', error);
      return;
    }

    const customerInfoListener = (nextCustomerInfo: CustomerInfo) => {
      setCustomerInfo(nextCustomerInfo);
    };

    Purchases.addCustomerInfoUpdateListener(customerInfoListener);

    return () => {
      Purchases.removeCustomerInfoUpdateListener(customerInfoListener);
    };
  }, []);

  useEffect(() => {
    if (!isConfigured) {
      return;
    }

    void refreshCustomerInfo();
    void refreshOfferings();
  }, [isConfigured, refreshCustomerInfo, refreshOfferings]);

  const purchasePackage = useCallback(
    async (
      productConfig: { packageId: string; productId: string },
      productKey: PurchaseProductKey,
      trigger: PurchaseTrigger
    ) => {
      const knownPackage = findPackageByProductId(offerings, productConfig);
      const baseProperties = {
        product_id: productKey,
        store_product_id: productConfig.productId,
        trigger,
        paywall: 'custom',
        price: knownPackage?.product.price ?? null,
        currency: knownPackage?.product.currencyCode ?? null,
        price_string: knownPackage?.product.priceString ?? null,
      };

      getPostHogClient().capture('paywall_purchase_tapped', baseProperties);

      if (isWeb() || !isConfigured) {
        getPostHogClient().capture('purchase_failed', {
          ...baseProperties,
          error_code: 'store_not_configured',
          user_cancelled: false,
        });
        return { customerInfo: null, success: false };
      }

      setIsLoading(true);
      setErrorMessage(null);

      try {
        const nextOfferings = offerings ?? (await refreshOfferings());
        const packageToPurchase = findPackageByProductId(nextOfferings, productConfig);

        if (!packageToPurchase) {
          const currentOffering =
            nextOfferings?.all[revenueCatConfig.offeringId] ?? nextOfferings?.current;
          const availablePackages =
            currentOffering?.availablePackages.map((item) => ({
              identifier: item.identifier,
              productIdentifier: item.product.identifier,
              packageType: item.packageType,
            })) ?? [];
          const availablePackagesSummary =
            availablePackages.length > 0
              ? availablePackages
                  .map(
                    (item) =>
                      `${item.identifier} -> ${item.productIdentifier} (${item.packageType})`
                  )
                  .join(', ')
              : 'none';

          console.warn('[revenuecat] package lookup failed', {
            configuredOfferingId: revenueCatConfig.offeringId,
            configuredPackageId: productConfig.packageId,
            configuredProductId: productConfig.productId,
            currentOfferingIdentifier: currentOffering?.identifier ?? null,
            availablePackages,
          });

          throw new Error(
            `RevenueCat package not found for product "${productConfig.productId}" in offering "${revenueCatConfig.offeringId}". ` +
              `Configured package id: "${productConfig.packageId}". ` +
              `Current offering: "${currentOffering?.identifier ?? 'none'}". ` +
              `Available packages: ${availablePackagesSummary}.`
          );
        }

        const result = await Purchases.purchasePackage(packageToPurchase);
        setCustomerInfo(result.customerInfo);

        // Real store price and currency (not the BRL fallback in monetizationConfig).
        getPostHogClient().capture('purchase_completed', {
          ...baseProperties,
          price: packageToPurchase.product.price,
          currency: packageToPurchase.product.currencyCode,
          price_string: packageToPurchase.product.priceString,
          revenue: packageToPurchase.product.price,
          transaction_id: result.transaction?.transactionIdentifier ?? null,
        });

        return { customerInfo: result.customerInfo, success: true };
      } catch (error) {
        const message = getErrorMessage(error);
        const { errorCode, errorMessage: rawErrorMessage, userCancelled } =
          getPurchaseErrorDetails(error);

        getPostHogClient().capture('purchase_failed', {
          ...baseProperties,
          error_code: errorCode,
          error_message: rawErrorMessage,
          user_cancelled: userCancelled,
        });

        if (message) {
          setErrorMessage(message);
          console.warn('[revenuecat] purchase failed', error);
        }

        return { customerInfo: null, success: false };
      } finally {
        setIsLoading(false);
      }
    },
    [isConfigured, offerings, refreshOfferings]
  );

  const purchaseConsumable = useCallback(
    async (trigger: PurchaseTrigger = 'unknown') => {
      return purchasePackage(revenueCatConfig.products.consumable, 'pass_24h', trigger);
    },
    [purchasePackage]
  );

  const purchaseLifetime = useCallback(async (trigger: PurchaseTrigger = 'unknown') => {
    const result = await purchasePackage(revenueCatConfig.products.lifetime, 'lifetime', trigger);

    if (result.success && !hasLifetimeProductAccess(result.customerInfo)) {
      setErrorMessage(
        `Purchase completed, but lifetime access was not detected for product "${revenueCatConfig.products.lifetime.productId}". ` +
          `Check the RevenueCat entitlement and product mapping.`
      );

      return { customerInfo: result.customerInfo, success: false };
    }

    return result;
  }, [purchasePackage]);

  const restorePurchases = useCallback(async () => {
    if (isWeb() || !isConfigured) {
      return null;
    }

    setIsLoading(true);
    setErrorMessage(null);

    getPostHogClient().capture('restore_purchases_tapped');

    try {
      const nextCustomerInfo = await Purchases.restorePurchases();
      setCustomerInfo(nextCustomerInfo);
      getPostHogClient().capture('restore_purchases_completed', {
        has_lifetime_access: hasLifetimeProductAccess(nextCustomerInfo),
        restored_pass_24h: nextCustomerInfo.nonSubscriptionTransactions.some(
          (transaction) =>
            matchesProductId(
              transaction.productIdentifier,
              revenueCatConfig.products.consumable.productId
            )
        ),
      });

      return nextCustomerInfo;
    } catch (error) {
      const message = getErrorMessage(error);
      const { errorCode, userCancelled } = getPurchaseErrorDetails(error);

      getPostHogClient().capture('restore_purchases_failed', {
        error_code: errorCode,
        user_cancelled: userCancelled,
      });

      if (message) {
        setErrorMessage(message);
        console.warn('[revenuecat] restore failed', error);
      }

      return null;
    } finally {
      setIsLoading(false);
    }
  }, [isConfigured]);

  const getCustomerInfoBeforePaywall = useCallback(async () => {
    try {
      return await Purchases.getCustomerInfo();
    } catch {
      return customerInfo;
    }
  }, [customerInfo]);

  const presentPaywall = useCallback(async (trigger: PurchaseTrigger = 'unknown') => {
    if (isWeb() || !isConfigured) {
      return null;
    }

    try {
      const openedAt = Date.now();
      const before = await getCustomerInfoBeforePaywall();
      const result = await RevenueCatUI.presentPaywall({ displayCloseButton: true });
      getPostHogClient().capture('revenuecat_paywall_closed', {
        result,
        conditional: false,
        trigger,
      });
      const after = await refreshCustomerInfo();
      trackNativePaywallPurchases(result, before, after, offerings, trigger, openedAt);

      return result;
    } catch (error) {
      const message = getErrorMessage(error);

      if (message) {
        setErrorMessage(message);
        console.warn('[revenuecat] paywall failed', error);
      }

      return null;
    }
  }, [getCustomerInfoBeforePaywall, isConfigured, offerings, refreshCustomerInfo]);

  const presentPaywallIfNeeded = useCallback(async (trigger: PurchaseTrigger = 'unknown') => {
    if (isWeb() || !isConfigured) {
      return null;
    }

    try {
      const openedAt = Date.now();
      const before = await getCustomerInfoBeforePaywall();
      const result = await RevenueCatUI.presentPaywallIfNeeded({
        requiredEntitlementIdentifier: revenueCatConfig.entitlementId,
        displayCloseButton: true,
      });
      getPostHogClient().capture('revenuecat_paywall_closed', {
        result,
        conditional: true,
        trigger,
      });
      const after = await refreshCustomerInfo();
      trackNativePaywallPurchases(result, before, after, offerings, trigger, openedAt);

      return result;
    } catch (error) {
      const message = getErrorMessage(error);

      if (message) {
        setErrorMessage(message);
        console.warn('[revenuecat] conditional paywall failed', error);
      }

      return null;
    }
  }, [getCustomerInfoBeforePaywall, isConfigured, offerings, refreshCustomerInfo]);

  const openCustomerCenter = useCallback(async () => {
    if (isWeb() || !isConfigured) {
      return;
    }

    try {
      await RevenueCatUI.presentCustomerCenter({
        callbacks: {
          onRestoreCompleted: ({ customerInfo: restoredCustomerInfo }) => {
            setCustomerInfo(restoredCustomerInfo);
          },
          onRestoreFailed: ({ error }) => {
            const message = getErrorMessage(error);

            if (message) {
              setErrorMessage(message);
            }
          },
        },
      });
      await refreshCustomerInfo();
    } catch (error) {
      const message = getErrorMessage(error);

      if (message) {
        setErrorMessage(message);
        console.warn('[revenuecat] customer center failed', error);
      }
    }
  }, [isConfigured, refreshCustomerInfo]);

  const value = useMemo<RevenueCatContextValue>(
    () => ({
      customerInfo,
      errorMessage,
      hasLifetimeAccess,
      isConfigured,
      isLoading,
      lastPass24hPurchaseAt,
      lifetimePriceString,
      offerings,
      pass24hPriceString,
      openCustomerCenter,
      presentPaywall,
      presentPaywallIfNeeded,
      purchaseConsumable,
      purchaseLifetime,
      refreshCustomerInfo,
      restorePurchases,
    }),
    [
      customerInfo,
      errorMessage,
      hasLifetimeAccess,
      isConfigured,
      isLoading,
      lastPass24hPurchaseAt,
      lifetimePriceString,
      offerings,
      pass24hPriceString,
      openCustomerCenter,
      presentPaywall,
      presentPaywallIfNeeded,
      purchaseConsumable,
      purchaseLifetime,
      refreshCustomerInfo,
      restorePurchases,
    ]
  );

  return <RevenueCatContext.Provider value={value}>{children}</RevenueCatContext.Provider>;
}

export function useRevenueCat() {
  const context = useContext(RevenueCatContext);

  if (!context) {
    throw new Error('useRevenueCat must be used inside RevenueCatProvider');
  }

  return context;
}
