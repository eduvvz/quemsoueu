import {
  BottomSheetBackdrop,
  BottomSheetBackdropProps,
  BottomSheetModal,
  BottomSheetScrollView,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GameButton } from '@/components/ui/GameButton';
import { GameText } from '@/components/ui/GameText';
import { t } from '@/lib/i18n';
import { monetizationConfig, useMonetization } from '@/lib/monetization';
import { getPostHogClient } from '@/lib/posthog';
import type { PurchaseTrigger } from '@/lib/revenuecat';
import { theme } from '@/lib/theme';

type PremiumOfferModalProps = {
  visible: boolean;
  trigger?: PurchaseTrigger;
  categoryName?: string;
  adCooldownRemainingMs: number;
  canWatchAd: boolean;
  isRewardedAdLoading?: boolean;
  rewardedAdError?: string | null;
  isPurchaseLoading?: boolean;
  lifetimePrice?: string;
  pass24hPrice?: string;
  purchaseError?: string | null;
  onClose: () => void;
  onOpenCustomerCenter?: () => void;
  onOpenRevenueCatPaywall?: () => void;
  onRestorePurchases?: () => void;
  onWatchAdToUnlockSession: () => void;
  onUnlock24hPass: () => void;
  onUnlockLifetime: () => void;
};

function formatPrice(value: number) {
  return `${monetizationConfig.pricing.currency} ${value.toFixed(2)}`;
}

function formatCooldown(totalMs: number) {
  const totalSeconds = Math.ceil(totalMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');

  return `${minutes}:${seconds}`;
}

export function PremiumOfferModal({
  visible,
  trigger = 'unknown',
  categoryName,
  adCooldownRemainingMs,
  canWatchAd,
  isRewardedAdLoading = false,
  rewardedAdError,
  isPurchaseLoading = false,
  lifetimePrice,
  pass24hPrice,
  purchaseError,
  onClose,
  onOpenCustomerCenter,
  onOpenRevenueCatPaywall,
  onRestorePurchases,
  onWatchAdToUnlockSession,
  onUnlock24hPass,
  onUnlockLifetime,
}: PremiumOfferModalProps) {
  const insets = useSafeAreaInsets();
  const bottomSheetRef = useRef<BottomSheetModal>(null);
  const snapPoints = useMemo(() => ['72%', '92%'], []);
  const isCategoryUnlock = Boolean(categoryName);
  const { isPremiumUser } = useMonetization();
  const isPremiumUserRef = useRef(isPremiumUser);
  const wasPremiumWhenOpenedRef = useRef(isPremiumUser);
  // Free path the player took instead of buying (the sheet closes for these too).
  const alternativeRef = useRef<'watch_ad' | 'revenuecat_paywall' | null>(null);
  isPremiumUserRef.current = isPremiumUser;

  useEffect(() => {
    if (visible) {
      wasPremiumWhenOpenedRef.current = isPremiumUserRef.current;
      alternativeRef.current = null;
      bottomSheetRef.current?.present();
      return;
    }

    bottomSheetRef.current?.dismiss();
  }, [visible]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={1}
        pressBehavior="close"
        style={[props.style, styles.backdrop]}
      />
    ),
    []
  );

  let freeActionLabel = t('app.premium.freeCtaBrowse');

  if (isRewardedAdLoading) {
    freeActionLabel = t('app.premium.freeCtaLoading');
  } else if (isCategoryUnlock && canWatchAd) {
    freeActionLabel = t('app.premium.freeCtaAd');
  } else if (isCategoryUnlock) {
    freeActionLabel = t('app.premium.freeCtaCooldown', {
      time: formatCooldown(adCooldownRemainingMs),
    });
  }

  const isFreeDisabled = isRewardedAdLoading || (isCategoryUnlock && !canWatchAd);
  const passPriceLabel = pass24hPrice ?? formatPrice(monetizationConfig.pricing.pass24h);
  const lifetimePriceLabel = lifetimePrice ?? formatPrice(monetizationConfig.pricing.lifetime);

  const paidActionLabel = isPurchaseLoading
    ? t('app.premium.purchaseLoading')
    : t('app.premium.passCta');
  const lifetimeActionLabel = isPurchaseLoading
    ? t('app.premium.purchaseLoading')
    : t('app.premium.lifetimeCta');

  return (
    <BottomSheetModal
      ref={bottomSheetRef}
      snapPoints={snapPoints}
      backdropComponent={renderBackdrop}
      backgroundStyle={styles.sheetBackground}
      handleIndicatorStyle={styles.handle}
      enablePanDownToClose
      onDismiss={() => {
        // The sheet also closes after a successful purchase: became_premium tells a
        // conversion apart from a real dismissal.
        const becamePremium = isPremiumUserRef.current && !wasPremiumWhenOpenedRef.current;
        const alternative = alternativeRef.current;

        getPostHogClient().capture('paywall_dismissed', {
          has_category: isCategoryUnlock,
          trigger,
          became_premium: becamePremium,
          alternative,
        });

        // Closed without buying or taking another path: triggers the "why not now?"
        // survey (survey event triggers can't filter on properties in PostHog's API).
        if (!becamePremium && !alternative) {
          getPostHogClient().capture('paywall_declined', {
            has_category: isCategoryUnlock,
            trigger,
          });
        }

        onClose();
      }}>
      <BottomSheetScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.sheetContent,
          { paddingBottom: Math.max(insets.bottom + theme.space.xl, theme.space.xxl) },
        ]}>
        <View style={styles.hero}>
          <View style={styles.badge}>
            <GameText variant="label" tone="accent">
              {t('app.premium.offerBadge')}
            </GameText>
          </View>
          <GameText variant="title" style={styles.centered}>
            {categoryName
              ? t('app.premium.titleCategory', { category: categoryName })
              : t('app.premium.title')}
          </GameText>
          <GameText tone="muted" style={styles.centered}>
            {t('app.premium.subtitle')}
          </GameText>
        </View>

        <View style={styles.benefits}>
          {['benefitNoAds', 'benefitAllCategories', 'benefitUnlimitedPlay'].map((key) => (
            <View key={key} style={styles.benefit}>
              <GameText variant="label">{t(`app.premium.${key}`)}</GameText>
            </View>
          ))}
        </View>

        <View style={styles.options}>
          <Pressable
            accessibilityRole="button"
            disabled={isPurchaseLoading}
            onPress={onUnlock24hPass}
            style={({ pressed }) => [
              styles.option,
              styles.optionPass,
              isPurchaseLoading && styles.optionDisabled,
              pressed && styles.pressed,
            ]}>
            <View style={[styles.valueBadge, styles.valueBadgeOnAccent]}>
              <GameText variant="label">{t('app.premium.mostPopular')}</GameText>
            </View>
            <View style={styles.optionCopy}>
              <GameText variant="label" tone="onAccent">
                {t('app.premium.passLabel')}
              </GameText>
              <GameText variant="heading" tone="onAccent">
                {t('app.premium.passTitle')}
              </GameText>
              <GameText tone="onAccent">{t('app.premium.passDescription')}</GameText>
            </View>
            <View style={styles.optionFooter}>
              <GameText variant="title" tone="onAccent" style={styles.tabular}>
                {passPriceLabel}
              </GameText>
              <GameText variant="label" tone="onAccent">
                {paidActionLabel}
              </GameText>
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={isPurchaseLoading}
            onPress={onUnlockLifetime}
            style={({ pressed }) => [
              styles.option,
              styles.optionLifetime,
              isPurchaseLoading && styles.optionDisabled,
              pressed && styles.pressed,
            ]}>
            <View style={[styles.valueBadge, styles.valueBadgeOutline]}>
              <GameText variant="label" tone="accent">
                {t('app.premium.bestValue')}
              </GameText>
            </View>
            <View style={styles.optionCopy}>
              <GameText variant="label" tone="accent">
                {t('app.premium.lifetimeLabel')}
              </GameText>
              <GameText variant="heading">{t('app.premium.lifetimeTitle')}</GameText>
              <GameText tone="muted">{t('app.premium.lifetimeDescription')}</GameText>
            </View>
            <View style={styles.optionFooter}>
              <GameText variant="title" style={styles.tabular}>
                {lifetimePriceLabel}
              </GameText>
              <GameText variant="label" tone="accent">
                {lifetimeActionLabel}
              </GameText>
            </View>
          </Pressable>
        </View>

        {purchaseError ? (
          <GameText variant="label" style={styles.errorText}>
            {purchaseError}
          </GameText>
        ) : null}

        <Pressable
          accessibilityRole="button"
          disabled={isFreeDisabled}
          onPress={() => {
            alternativeRef.current = 'watch_ad';
            onWatchAdToUnlockSession();
          }}
          style={({ pressed }) => [
            styles.freeLink,
            isFreeDisabled && styles.optionDisabled,
            pressed && styles.pressed,
          ]}>
          <GameText variant="heading" style={styles.freeLinkText}>
            {freeActionLabel}
          </GameText>
          <GameText variant="label" tone="muted" style={styles.centered}>
            {t(
              isCategoryUnlock ? 'app.premium.freeDescription' : 'app.premium.freeDescriptionBrowse',
              { rounds: monetizationConfig.free.sessionRoundsPerAd }
            )}
          </GameText>
        </Pressable>
        {rewardedAdError ? (
          <GameText accessibilityRole="alert" variant="label" style={styles.errorText}>
            {rewardedAdError}
          </GameText>
        ) : null}

        <View style={styles.utilityActions}>
          {onOpenRevenueCatPaywall ? (
            <GameButton
              variant="link"
              label={t('app.premium.revenueCatPaywall')}
              disabled={isPurchaseLoading}
              onPress={() => {
                alternativeRef.current = 'revenuecat_paywall';
                onOpenRevenueCatPaywall();
              }}
            />
          ) : null}
          {onRestorePurchases ? (
            <GameButton
              variant="link"
              label={t('app.premium.restorePurchases')}
              disabled={isPurchaseLoading}
              onPress={onRestorePurchases}
            />
          ) : null}
          {onOpenCustomerCenter ? (
            <GameButton
              variant="link"
              label={t('app.premium.managePurchases')}
              disabled={isPurchaseLoading}
              onPress={onOpenCustomerCenter}
            />
          ) : null}
        </View>

        <GameButton variant="link" label={t('app.premium.notNow')} onPress={onClose} />
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: theme.colors.overlay,
  },
  sheetBackground: {
    backgroundColor: theme.colors.background,
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
  },
  sheetContent: {
    gap: theme.space.lg,
    paddingHorizontal: theme.space.lg,
    paddingTop: theme.space.sm,
  },
  handle: {
    width: 46,
    height: 5,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.textMuted,
  },
  centered: {
    textAlign: 'center',
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
  hero: {
    alignItems: 'center',
    gap: theme.space.sm,
    paddingHorizontal: theme.space.sm,
  },
  badge: {
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.colors.accent,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.xs,
  },
  benefits: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: theme.space.sm,
  },
  benefit: {
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.xs,
  },
  options: {
    gap: theme.space.md,
  },
  option: {
    gap: theme.space.md,
    borderRadius: theme.radius.md,
    padding: theme.space.lg,
  },
  optionPass: {
    backgroundColor: theme.colors.accent,
  },
  optionLifetime: {
    backgroundColor: theme.colors.surface,
    borderWidth: 2,
    borderColor: theme.colors.accent,
  },
  optionDisabled: {
    opacity: 0.5,
  },
  pressed: {
    transform: [{ scale: 0.99 }],
  },
  optionCopy: {
    gap: theme.space.xs,
    paddingRight: 96,
  },
  optionFooter: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  valueBadge: {
    position: 'absolute',
    top: theme.space.md,
    right: theme.space.md,
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.space.sm,
    paddingVertical: theme.space.xs,
  },
  valueBadgeOnAccent: {
    backgroundColor: theme.colors.onAccent,
  },
  valueBadgeOutline: {
    borderWidth: 1,
    borderColor: theme.colors.accent,
  },
  freeLink: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    gap: theme.space.xs,
    paddingHorizontal: theme.space.md,
  },
  freeLinkText: {
    textAlign: 'center',
    textDecorationLine: 'underline',
  },
  errorText: {
    color: theme.colors.pass,
    textAlign: 'center',
  },
  utilityActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: theme.space.lg,
  },
});
