import { Text, type TextProps } from 'react-native';

import { theme, type TypeVariant } from '@/lib/theme';

type Tone = 'default' | 'muted' | 'accent' | 'onAccent';

const toneColors: Record<Tone, string> = {
  default: theme.colors.text,
  muted: theme.colors.textMuted,
  accent: theme.colors.accent,
  onAccent: theme.colors.onAccent,
};

type GameTextProps = TextProps & {
  variant?: TypeVariant;
  tone?: Tone;
};

/** Text in the game's type scale and colors. The caller's style comes last. */
export function GameText({ variant = 'body', tone = 'default', style, ...props }: GameTextProps) {
  return <Text {...props} style={[theme.type[variant], { color: toneColors[tone] }, style]} />;
}
