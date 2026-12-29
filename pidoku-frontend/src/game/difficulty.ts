/** The difficulties a puzzle can have, easiest first (pidoku-api's Difficulty, in lowercase as it sends them). */
export const DIFFICULTIES = ['trivial', 'easy', 'medium', 'hard', 'expert', 'fiendish'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** The difficulties each day has a daily of, easiest first (`pidoku.daily.difficulties` in the API). */
export const DAILY_DIFFICULTIES = ['easy', 'medium', 'hard', 'expert', 'fiendish'] as const satisfies readonly Difficulty[];
