import { shouldOfferTrackingPrompt } from '@/lib/tracking-permission';

type Input = Parameters<typeof shouldOfferTrackingPrompt>[0];

const base: Input = {
  platform: 'ios',
  status: 'undetermined',
  completedRounds: 1,
  alreadyOfferedThisSession: false,
  isPracticeRound: false,
  isPaywallOpen: false,
};

describe('shouldOfferTrackingPrompt', () => {
  it('offers after the first completed round on iOS', () => {
    expect(shouldOfferTrackingPrompt(base)).toBe(true);
  });

  const variations: [string, Partial<Input>][] = [
    ['android', { platform: 'android' }],
    ['denied', { status: 'denied' }],
    ['granted', { status: 'granted' }],
    ['no completed round', { completedRounds: 0 }],
    ['already offered this session', { alreadyOfferedThisSession: true }],
    ['practice round', { isPracticeRound: true }],
    ['paywall open', { isPaywallOpen: true }],
  ];

  it.each(variations)('does not offer: %s', (_name, override) => {
    expect(shouldOfferTrackingPrompt({ ...base, ...override })).toBe(false);
  });
});
