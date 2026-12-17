/**
 * Correct/pass feedback. The card animation (pop + settle) sets the game's pace: the next
 * card appears when it ends. The full-screen flash runs alongside it and holds at full
 * opacity long enough for "Acertou!/Passou" to be read, ending at the same moment.
 */
export const FEEDBACK_CONTENT_MS = { pop: 140, settle: 180 } as const;

export const FEEDBACK_FLASH_MS = { fadeIn: 70, hold: 120, fadeOut: 130 } as const;
