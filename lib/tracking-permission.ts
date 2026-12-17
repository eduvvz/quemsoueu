export type TrackingStatus = 'undetermined' | 'granted' | 'denied' | 'restricted';

type TrackingOfferInput = {
  platform: string;
  status: TrackingStatus;
  completedRounds: number;
  alreadyOfferedThisSession: boolean;
  isPracticeRound: boolean;
  isPaywallOpen: boolean;
};

/** App Tracking Transparency is asked once, on iOS, after the first real round ends. */
export function shouldOfferTrackingPrompt({
  platform,
  status,
  completedRounds,
  alreadyOfferedThisSession,
  isPracticeRound,
  isPaywallOpen,
}: TrackingOfferInput): boolean {
  return (
    platform === 'ios' &&
    status === 'undetermined' &&
    completedRounds >= 1 &&
    !alreadyOfferedThisSession &&
    !isPracticeRound &&
    !isPaywallOpen
  );
}
