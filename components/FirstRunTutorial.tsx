import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/lib/i18n';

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
        <Text style={styles.title}>{t('app.game.firstRun.title')}</Text>

        <View style={styles.demo}>
          <Animated.Text style={[styles.demoLabel, styles.demoPass, { opacity: passOpacity }]}>
            {`↑ ${t('app.game.pass')}`}
          </Animated.Text>
          <Animated.View style={[styles.phone, { transform: [{ perspective: 600 }, { rotateX }] }]}>
            <Text style={styles.phoneText}>{t('app.game.currentPrompt')}</Text>
          </Animated.View>
          <Animated.Text style={[styles.demoLabel, styles.demoCorrect, { opacity: correctOpacity }]}>
            {`↓ ${t('app.game.correct')}`}
          </Animated.Text>
        </View>

        <View style={styles.steps}>
          <Text style={styles.step}>{t('app.game.firstRun.stepHold')}</Text>
          <Text style={styles.step}>{t('app.game.firstRun.stepCorrect')}</Text>
          <Text style={styles.step}>{t('app.game.firstRun.stepPass')}</Text>
        </View>

        <Pressable
          onPress={onPractice}
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
          <Text style={styles.primaryButtonText}>
            {t('app.game.firstRun.practice', { count: practiceCardCount })}
          </Text>
        </Pressable>
        <Pressable
          onPress={onSkip}
          style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}>
          <Text style={styles.secondaryButtonText}>{t('app.game.firstRun.skip')}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 10,
    backgroundColor: '#111827',
  },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    paddingHorizontal: 22,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '900',
    textAlign: 'center',
  },
  demo: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: 14,
    paddingVertical: 12,
  },
  demoLabel: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '900',
  },
  demoPass: {
    color: '#F87171',
  },
  demoCorrect: {
    color: '#4ADE80',
  },
  phone: {
    width: 150,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    backgroundColor: '#FACC15',
    paddingHorizontal: 8,
  },
  phoneText: {
    color: '#111827',
    fontSize: 15,
    fontWeight: '900',
    textAlign: 'center',
  },
  steps: {
    width: '100%',
    maxWidth: 460,
    gap: 10,
  },
  step: {
    overflow: 'hidden',
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 21,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  primaryButton: {
    width: '100%',
    maxWidth: 460,
    alignItems: 'center',
    borderRadius: 999,
    backgroundColor: '#FACC15',
    paddingVertical: 16,
  },
  primaryButtonText: {
    color: '#111827',
    fontSize: 17,
    fontWeight: '900',
  },
  secondaryButton: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  secondaryButtonText: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 15,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.82,
  },
});
