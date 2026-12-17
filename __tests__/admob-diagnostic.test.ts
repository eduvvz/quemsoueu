import { shouldReportAdmobStage } from '../lib/admob-diagnostic';

describe('diagnóstico do AdMob', () => {
  test.each(['init_started', 'init_succeeded'])('%s (toda abertura do app) não vai para o PostHog', (stage) => {
    expect(shouldReportAdmobStage(stage)).toBe(false);
  });

  test.each([
    'init_failed',
    'consent_failed',
    'ad_request_started',
    'ad_request_loaded',
    'ad_request_failed',
    'ad_request_timeout',
    'ad_request_reward_earned',
  ])('%s continua indo (falhas e taxa de preenchimento)', (stage) => {
    expect(shouldReportAdmobStage(stage)).toBe(true);
  });
});
