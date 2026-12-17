/**
 * AdMob stages sent as `admob_diagnostic`. SDK start-up succeeds on every launch and made up
 * two thirds of these events without telling anything: only failures and the ad request
 * lifecycle (fill rate, timeouts, rewards) are reported.
 */
const ROUTINE_STAGES = new Set(['init_started', 'init_succeeded']);

export function shouldReportAdmobStage(stage: string) {
  return !ROUTINE_STAGES.has(stage);
}
