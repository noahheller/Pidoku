/**
 * Practice, with its bundled lessons, loads the first time it's opened rather than with the home
 * screen. Once loaded, App renders its pages right away (see practicePage in App.tsx).
 */

export type PracticeModule = typeof import('../practice/PracticePage');

let loaded: PracticeModule | null = null;

/**
 * Loads practice. main.tsx calls it before the first render of a practice address, whose page was
 * prerendered: the app's first render is then the page itself, not a spinner over it.
 */
export function loadPractice(): Promise<PracticeModule> {
  return import('../practice/PracticePage').then((m) => (loaded = m));
}

/** Practice, if it has loaded. */
export function loadedPractice(): PracticeModule | null {
  return loaded;
}
