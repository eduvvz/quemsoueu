import { useEffect, useRef } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GameButton } from '@/components/ui/GameButton';
import { GameText } from '@/components/ui/GameText';
import { t } from '@/lib/i18n';
import { theme } from '@/lib/theme';

type FirstRunTutorialProps = {
  practiceCardCount: number;
  onPractice: () => void;
  onSkip: () => void;
};

const TILT_DEGREES = 28;

/** Shown once, before the very first round: how to hold the phone and score or pass. */
export function FirstRunTutorial({ practiceCardCount, onPractice, onSkip }: FirstRunTutorialProps) {
  const insets = useSafeAreaInsets();
  const tilt = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const step = (toValue: number, duration: number) =>
      Animated.timing(tilt, {
        toValue,
        duration,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      });

    const animation = Animated.loop(
      Animated.sequence([
        step(1, 420),
        Animated.delay(520),
        step(0, 320),
        Animated.delay(260),
        step(-1, 420),
        Animated.delay(520),
        step(0, 320),
        Animated.delay(260),
      ])
    );

    animation.start();

    return () => animation.stop();
  }, [tilt]);

  const rotateX = tilt.interpolate({
    inputRange: [-1, 1],
    outputRange: [`-${TILT_DEGREES}deg`, `${TILT_DEGREES}deg`],
  });
  // tilt = 1: head down (correct, screen faces the floor). tilt = -1: head up (pass).
  const correctOpacity = tilt.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: [0.35, 0.35, 1],
  });
  const passOpacity = tilt.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: [1, 0.35, 0.35],
  });

  return (
    <View style={styles.overlay}>
      <ScrollView
        bounces={false}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 20, paddingBottom: Math.max(insets.bottom + 20, 28) },
        ]}>
        <GameText variant="title" style={styles.centered}>
          {t('app.game.firstRun.title')}
        </GameText>

        <View style={styles.demo}>
          <Animated.Text style={[styles.demoLabel, styles.demoPass, { opacity: passOpacity }]}>
            {`↑ ${t('app.game.pass')}`}
          </Animated.Text>
          <Animated.View style={[styles.phone, { transform: [{ perspective: 600 }, { rotateX }] }]}>
            <GameText variant="label" tone="onAccent" style={styles.centered}>
              {t('app.game.currentPrompt')}
            </GameText>
          </Animated.View>
          <Animated.Text style={[styles.demoLabel, styles.demoCorrect, { opacity: correctOpacity }]}>
            {`↓ ${t('app.game.correct')}`}
          </Animated.Text>
        </View>

        <View style={styles.steps}>
          {(['stepHold', 'stepCorrect', 'stepPass'] as const).map((step) => (
            <View key={step} style={styles.step}>
              <GameText>{t(`app.game.firstRun.${step}`)}</GameText>
            </View>
          ))}
        </View>

        <GameButton
          label={t('app.game.firstRun.practice', { count: practiceCardCount })}
          onPress={onPractice}
          style={styles.primaryButton}
        />
        <GameButton variant="link" label={t('app.game.firstRun.skip')} onPress={onSkip} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 10,
    backgroundColor: theme.colors.background,
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.lg,
    paddingHorizontal: theme.space.xl,
  },
  centered: {
    textAlign: 'center',
  },
  demo: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: theme.space.md,
    paddingVertical: theme.space.md,
  },
  demoLabel: {
    ...theme.type.heading,
    flexShrink: 1,
  },
  demoPass: {
    color: theme.colors.pass,
  },
  demoCorrect: {
    color: theme.colors.correct,
  },
  phone: {
    width: 150,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: theme.space.sm,
  },
  steps: {
    width: '100%',
    maxWidth: 460,
    gap: theme.space.sm,
  },
  step: {
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.md,
  },
  primaryButton: {
    width: '100%',
    maxWidth: 460,
  },
});
