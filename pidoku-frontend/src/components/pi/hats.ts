import { createContext, type ComponentType } from 'react';
import { Mortarboard } from './Mortarboard';
import type { HatProps } from './pi';

/**
 * Pi's hats, by name. To add one:
 * 1. Draw it as a component taking {@link HatProps}, in this folder (see Mortarboard.tsx). It's
 *    SVG in Pi's own coordinates; `HEAD` in pi.ts says where Pi's head is and what to keep clear.
 * 2. Add it here.
 * Then pass its name as `hat` to PiSays or PiFace, or wrap part of the app in
 * `<PiHatContext value="...">` to dress every Pi inside it. PiGuide.test.tsx draws every hat in
 * every mood.
 */
export const PI_HATS = {
  mortarboard: Mortarboard,
} satisfies Record<string, ComponentType<HatProps>>;

export type PiHat = keyof typeof PI_HATS;

/** The hat Pi wears unless told otherwise: the professor's, for teaching. */
export const DEFAULT_HAT: PiHat = 'mortarboard';

/**
 * The hat for every Pi inside it, so one part of the game can dress Pi without passing a prop to
 * each one. A `hat` prop on PiSays or PiFace still wins.
 */
export const PiHatContext = createContext<PiHat>(DEFAULT_HAT);
