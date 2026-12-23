/** Months of made-up solves, for the stats page and the Lab: too many to play here. The same every time. */

const DIFFICULTIES = ['trivial', 'easy', 'medium', 'hard', 'expert', 'fiendish'];
const START_MS = [150_000, 420_000, 720_000, 1_100_000, 1_600_000, 2_300_000];
const DIGITS = [3, 1, 4, 1, 5, 9, 2, 6, 5];
const DAY = 24 * 60 * 60 * 1000;

function randoms(seed: number): () => number {
  let x = seed;
  return () => (x = (x * 48271) % 2147483647) / 2147483647;
}

const normal = (random: () => number) => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());

/** A player who gets faster: `count` solves over the last `days` days. */
export function madeUpSolves(count: number, { supporter, days = 160, now = Date.now() }: { supporter: boolean; days?: number; now?: number }) {
  const random = randoms(20_261_223);
  const solves = Array.from({ length: count }, (_, i) => {
    const level = [1, 1, 1, 2, 2, 3, 3, 0, 4, 5][Math.floor(random() * 10)];
    const mistakes = random() < 0.25 ? 1 : 0;
    const hints = random() < 0.1 ? 1 : 0;
    // One left open over dinner.
    const slow = i === Math.floor(count * 0.6) ? 4 : 1;
    const evening = new Date(now - ((count - i) * days * DAY) / count);
    evening.setUTCHours(random() < 0.7 ? 19 + Math.floor(random() * 4) : 7 + Math.floor(random() * 10), Math.floor(random() * 60));
    return {
      shareCode: 'ABCD2345',
      difficulty: DIFFICULTIES[level],
      daily: random() < 0.6,
      random: false,
      race: false,
      completedAt: evening.toISOString(),
      gameMs: Math.round(START_MS[level] * (i + 1) ** -0.16 * Math.exp(0.28 * normal(random)) * slow),
      mistakePenaltyMs: mistakes * 12_000,
      hintPenaltyMs: hints * 90_000,
      mistakes,
      hintsUsed: hints * 3,
      autoNotes: false,
      digits: 38 + level * 3,
      counts: true,
    };
  }).map((s) => ({ ...s, random: !s.daily }));
  return { supporter, currentStreak: 12, bestStreak: 31, unfinishedMs: 1_500_000, truncated: false, solves };
}

/** Kept solves, digit by digit: mostly from the top of the board down, slowing in the middle, and slower on 1s and 5s. */
export function madeUpDigits(count: number) {
  const random = randoms(31_415);
  return {
    solves: Array.from({ length: count }, (_, n) => {
      const cells = Array.from({ length: 81 }, (_, cell) => cell)
        .filter(() => random() < 0.6)
        .map((cell) => ({ cell, at: cell / 81 + 1.2 * random() }))
        .sort((a, b) => a.at - b.at);
      let t = 0;
      return {
        difficulty: DIFFICULTIES[1 + (n % 3)],
        completedAt: new Date(Date.now() - n * DAY).toISOString(),
        size: 9,
        notesKnown: true,
        complete: true,
        moves: cells.map(({ cell }, i) => {
          const digit = DIGITS[Math.floor(random() * 9)];
          const through = i / cells.length;
          const pace = Math.round(9_000 * (0.4 + 2 * Math.exp(-((through - 0.45) ** 2) / 0.03)) * (1 - 0.7 * through) * (digit === 1 || digit === 5 ? 1.5 : 1) * Math.exp(0.6 * normal(random)));
          t += pace;
          return [t, cell, digit, i === 0 ? null : pace];
        }),
      };
    }),
  };
}
