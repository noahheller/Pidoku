/**
 * What Pi (components/PiGuide.tsx) and its hats share: the moods, the colours that stay the same
 * in every theme, and where on Pi's head a hat goes.
 */

/**
 * Pi's face, which tells the player how it's going at a glance:
 * - talk: explaining what to do
 * - think: giving a hint
 * - oops: that wasn't it (worried, not cross: the message says why and to try again)
 * - happy: found it
 */
export type PiMood = 'talk' | 'think' | 'oops' | 'happy';

export const PI_MOODS: readonly PiMood[] = ['talk', 'think', 'oops', 'happy'];

/** Dark ink for pupils, glasses, eyebrows and mouths: the same in light and dark themes. */
export const INK = '#1d1b26';

/** Gold, for sparkles and trim. */
export const GOLD = '#ffc94d';

/**
 * Where a hat goes. Pi is drawn in a 64-wide box (viewBox `0 -6 64 70`). Its head is the π's bar:
 * x 5 to 59, top edge at y 9, ends rounded (radius 10.5). A hat sits on that edge, centred on
 * x 32, and may rise above the box (the svg overflows) to about y -14. Across the eyebrows (x 19
 * to 45) it must stay above y 10.5, or it covers them and Pi looks cross.
 */
export const HEAD = { left: 5, right: 59, top: 9, centre: 32, browsTop: 10.5 } as const;

/** What a hat is drawn with: Pi's mood, so it can react (the mortarboard is tossed when Pi's happy). */
export interface HatProps {
  mood: PiMood;
}
