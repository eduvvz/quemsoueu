import { StyleSheet, View } from 'react-native';

import { GameText } from '@/components/ui/GameText';
import { t } from '@/lib/i18n';
import { theme } from '@/lib/theme';

/**
 * Between the practice and the real round: the player has the phone on the forehead and
 * can't read the screen, but friends see it and the end sound plays with it.
 */
export function PracticeDoneOverlay() {
  const title = t('app.game.practiceDone.title');

  return (
    <View accessibilityRole="alert" accessibilityLabel={title} style={styles.overlay}>
      <View style={styles.badge}>
        <GameText variant="label" tone="accent">
          {t('app.game.practiceDone.badge')}
        </GameText>
      </View>
      <GameText
        variant="display"
        tone="onAccent"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.5}
        style={styles.centered}>
        {title}
      </GameText>
      <GameText variant="heading" tone="onAccent" style={styles.centered}>
        {t('app.game.practiceDone.body')}
      </GameText>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space.sm,
    paddingHorizontal: theme.space.xxl,
    backgroundColor: theme.colors.accent,
  },
  badge: {
    borderRadius: theme.radius.pill,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.xs,
  },
  centered: {
    textAlign: 'center',
  },
});
