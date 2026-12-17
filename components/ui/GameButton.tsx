import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { GameText } from '@/components/ui/GameText';
import { theme } from '@/lib/theme';

type GameButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'link';
  size?: 'lg' | 'md';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
};

const SHADOW_DEPTH = 4;

/** The game's button: primary sinks into its hard shadow when pressed. */
export function GameButton({
  label,
  onPress,
  variant = 'primary',
  size = 'lg',
  disabled = false,
  style,
  accessibilityLabel,
  testID,
}: GameButtonProps) {
  const isLink = variant === 'link';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={isLink ? 8 : undefined}
      onPress={disabled ? undefined : onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        size === 'lg' ? styles.lg : styles.md,
        variant === 'primary' && styles.primary,
        variant === 'primary' && pressed && styles.primaryPressed,
        variant === 'secondary' && styles.secondary,
        variant === 'secondary' && pressed && styles.secondaryPressed,
        isLink && styles.link,
        disabled && styles.disabled,
        style,
      ]}>
      <GameText
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        variant={isLink ? 'label' : 'heading'}
        tone={variant === 'primary' ? 'onAccent' : isLink ? 'muted' : 'default'}
        style={isLink && styles.linkText}>
        {label}
      </GameText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.lg,
  },
  lg: {
    minHeight: 56,
  },
  md: {
    minHeight: 44,
  },
  primary: {
    backgroundColor: theme.colors.accent,
    shadowColor: theme.colors.accentShadow,
    shadowOffset: { width: 0, height: SHADOW_DEPTH },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: SHADOW_DEPTH,
    marginBottom: SHADOW_DEPTH,
  },
  primaryPressed: {
    shadowOffset: { width: 0, height: 0 },
    elevation: 0,
    transform: [{ translateY: SHADOW_DEPTH }],
  },
  secondary: {
    backgroundColor: theme.colors.surface,
    // Same total height as the primary, whose face sits on a hard shadow.
    marginBottom: SHADOW_DEPTH,
  },
  secondaryPressed: {
    backgroundColor: theme.colors.surfaceRaised,
  },
  link: {
    minHeight: 44,
    backgroundColor: 'transparent',
  },
  linkText: {
    textDecorationLine: 'underline',
  },
  disabled: {
    opacity: 0.5,
  },
});
