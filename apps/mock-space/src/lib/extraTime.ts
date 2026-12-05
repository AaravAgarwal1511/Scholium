/**
 * Extra time, as an exam access arrangement grants it: a percentage on top of
 * the paper's length. The choice is remembered on the account (auth
 * user_metadata), so a student who has it never has to set it again.
 */
export const EXTRA_TIME_OPTIONS = [0, 25, 50] as const;
export type ExtraTimePct = (typeof EXTRA_TIME_OPTIONS)[number];

export const EXTRA_TIME_METADATA_KEY = "mock_space_extra_time";

export function isExtraTimePct(value: unknown): value is ExtraTimePct {
  return EXTRA_TIME_OPTIONS.includes(value as ExtraTimePct);
}

/** Whole minutes allowed with extra time, rounded up — never a second short. */
export function withExtraTime(minutes: number, pct: number): number {
  return Math.ceil((minutes * (100 + pct)) / 100);
}
