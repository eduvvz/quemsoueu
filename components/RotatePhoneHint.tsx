import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';

import { GameButton } from '@/components/ui/GameButton';
import { GameText } from '@/components/ui/GameText';
import { t } from '@/lib/i18n';
import { theme } from '@/lib/theme';

type RotatePhoneHintProps = {
  skipLabel?: string;
  onSkip?: () => void;
};

const PHONE_WIDTH = 84;
const PHONE_HEIGHT = 150;

/**
 * Shown while the phone is upright during a round: a phone in the game's colors turns on its
 * side, on a loop, with the two things to do (turn it, then put it on the forehead).
 */
export function RotatePhoneHint({ skipLabel, onSkip }: RotatePhoneHintProps) {
  const turn = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let isCancelled = false;
    let loop: Animated.CompositeAnimation | null = null;

    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduceMotion) => {
        if (isCancelled) {
          return;
        }

        // Reduced motion: the phone is simply shown already on its side.
        if (reduceMotion) {
          turn.setValue(1);
          return;
        }

        loop = Animated.loop(
          Animated.sequence([
            Animated.delay(450),
            Animated.timing(turn, {
              toValue: 1,
              duration: 650,
              easing: Easing.inOut(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.delay(1000),
            Animated.timing(turn, {
              toValue: 0,
              duration: 300,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
          ])
        );
        loop.start();
      });

    return () => {
      isCancelled = true;
      loop?.stop();
    };
  }, [turn]);

  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-90deg'] });

  return (
    <View style={styles.container}>
      <View
        testID="rotate-phone-illustration"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.illustration}>
        <Animated.View style={[styles.phone, { transform: [{ rotate }] }]}>
          <GameText variant="label" tone="accent" style={styles.centered}>
            {t('app.home.logo')}
          </GameText>
        </Animated.View>
      </View>

      <GameText variant="title" style={styles.centered}>
        {t('app.game.rotate.title')}
      </GameText>
      <GameText tone="muted" style={styles.centered}>
        {t('app.game.rotate.body')}
      </GameText>

      <View style={styles.steps}>
        {[
          ['1', t('app.game.rotate.stepSide')],
          ['2', t('app.game.rotate.stepForehead')],
        ].map(([number, label]) => (
          <View key={number} style={styles.step}>
            <GameText variant="label" tone="accent">
              {number}
            </GameText>
            <GameText variant="label">{label}</GameText>
          </View>
        ))}
      </View>

      {skipLabel && onSkip ? <GameButton variant="link" label={skipLabel} onPress={onSkip} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: theme.space.lg,
    paddingHorizontal: theme.space.xl,
  },
  illustration: {
    // Room for the phone once it lies on its side.
    width: PHONE_HEIGHT,
    height: PHONE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.space.sm,
  },
  phone: {
    width: PHONE_WIDTH,
    height: PHONE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    borderWidth: 5,
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.surface,
    padding: theme.space.sm,
  },
  centered: {
    textAlign: 'center',
  },
  steps: {
    flexDirection: 'row',
    gap: theme.space.sm,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space.xs,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.xs,
  },
});
