import { describe, expect, it } from 'vitest';

/**
 * The folders are layers: each uses only the ones in layers before its own in {@link LAYERS}, so none of them
 * depend on each other in a circle, and features side by side don't know each other. What two of them need
 * goes further down. Reads the sources' imports, as the API's PackageLayersTest does. What each folder holds
 * is in CLAUDE.md.
 */

/** Lowest first. main.tsx, in no folder, is above them all. */
const LAYERS = [
  ['game'],
  ['storage', 'puzzles'],
  ['api'],
  ['ui'],
  ['player', 'board'],
  ['friends', 'practice', 'tutorial'],
  ['leaderboard', 'breakdown', 'stats'],
  ['play'],
  ['party', 'home', 'profile', 'you'],
  ['app'],
  ['prerender'],
];

/** Every source file but the tests, by its path here, e.g. './play/Game.tsx'. */
const sources = import.meta.glob<string>(['./*/**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true });
/** A file used, by its path: imported, re-exported or loaded on demand. */
const USE = /(?:\bfrom |\bimport |\bimport\()'(\.[^']+)'/g;

const folderOf = (path: string) => path.split('/')[1];

const layer = (folder: string) => LAYERS.findIndex((folders) => folders.includes(folder));

/** Where src/ is taken to be, to follow the paths from. */
const SRC = 'file:///project/frontend/src/';

/** The folder under src/ that `use`, in the file at `path`, leads to; null for a file in no folder of it. */
function folderUsed(path: string, use: string): string | null {
  const used = new URL(use, new URL(path, SRC)).href;
  const [first] = used.startsWith(SRC) ? used.slice(SRC.length).split('/') : [''];
  return first === '' || first.includes('.') ? null : first;
}

describe('the folders of src/', () => {
  it('each use only the layers below their own', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100);
    const wrong = Object.entries(sources).flatMap(([path, source]) => {
      const from = folderOf(path);
      return [...source.matchAll(USE)]
        .map(([, use]) => folderUsed(path, use))
        .filter((to) => to !== null && to !== from && layer(to) >= layer(from))
        .map((to) => `${path.slice(2)} uses ${to}`);
    });
    expect([...new Set(wrong)]).toEqual([]);
  });

  it('are each in one layer: a new one goes above everything it uses', () => {
    expect([...new Set(Object.keys(sources).map(folderOf))].sort()).toEqual(LAYERS.flat().sort());
  });
});
