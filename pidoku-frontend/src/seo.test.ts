import { describe, expect, it } from 'vitest';
import appSource from './App.tsx?raw';
import firebaseSource from '../../firebase.json?raw';
import { LESSONS } from './practice/lessons';
import { canonicalUrl, INDEXED_PATHS, lessonPath, pageMeta, SITE_URL } from './seo';

interface Hosting {
  cleanUrls: boolean;
  rewrites: { source: string; destination?: string }[];
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

const hosting = (JSON.parse(firebaseSource) as { hosting: Hosting }).hosting;

/** The `path`s of App.tsx's routes, read from its source. */
const routes = [...appSource.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]);

/** A Firebase Hosting glob as a regular expression: `**`, `*` and `@(a|b)`. */
function glob(pattern: string): RegExp {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    if (pattern.startsWith('**', i)) {
      re += '.*';
      i++;
    } else if (pattern[i] === '*') {
      re += '[^/]*';
    } else if (pattern.startsWith('@(', i)) {
      const end = pattern.indexOf(')', i);
      re += `(?:${pattern.slice(i + 2, end)})`;
      i = end;
    } else {
      re += pattern[i].replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${re}$`);
}

/** Whether Hosting serves the app shell (app.html) for this address. */
function servesApp(path: string): boolean {
  return hosting.rewrites.some((r) => r.destination === '/app.html' && glob(r.source).test(path));
}

/** Whether Hosting sends `X-Robots-Tag: noindex` for this address. */
function noindexHeader(path: string): boolean {
  return hosting.headers.some((h) => h.headers.some((x) => x.key === 'X-Robots-Tag' && x.value === 'noindex') && glob(h.source).test(path));
}

/** A route's address with its parameters filled in. */
function sample(route: string): string {
  return route.replace(/:\w+/g, 'SAMPLE1');
}

describe('firebase.json', () => {
  it('serves every route in App.tsx: a prerendered page, or app.html marked noindex', () => {
    expect(routes.length).toBeGreaterThan(15);
    for (const route of routes) {
      if (route === '*') continue;
      // Every lesson is prerendered; any other technique name is a 404.
      if (route === '/practice/:strategy') {
        for (const lesson of LESSONS) expect(INDEXED_PATHS).toContain(lessonPath(lesson.strategy));
        continue;
      }
      const path = sample(route);
      if (INDEXED_PATHS.includes(path)) {
        expect(servesApp(path), `${path} is prerendered, not app.html`).toBe(false);
        expect(noindexHeader(path), `${path} is indexed`).toBe(false);
      } else {
        expect(servesApp(path), `${route} needs a rewrite to /app.html in firebase.json`).toBe(true);
        expect(noindexHeader(path), `${route} needs an X-Robots-Tag: noindex header in firebase.json`).toBe(true);
        expect(pageMeta(path).index, path).toBe(false);
      }
    }
  });

  it('leaves unknown addresses to 404.html', () => {
    for (const path of ['/nope', '/practice/NOT_A_TECHNIQUE', '/tutorial/extra', '/assets/gone.js']) expect(servesApp(path), path).toBe(false);
  });

  it('serves the prerendered pages without .html', () => {
    expect(hosting.cleanUrls).toBe(true);
  });
});

describe('pageMeta', () => {
  it('indexes the public pages, each with its own title and description', () => {
    expect(INDEXED_PATHS).toEqual(expect.arrayContaining(['/', '/tutorial', '/practice', '/practice/intro', '/privacy']));
    const metas = INDEXED_PATHS.map(pageMeta);
    for (const meta of metas) expect(meta.index).toBe(true);
    expect(new Set(metas.map((m) => m.title)).size).toBe(metas.length);
    expect(new Set(metas.map((m) => m.description)).size).toBe(metas.length);
  });

  it('describes a lesson by its technique', () => {
    const meta = pageMeta('/practice/NAKED_PAIR');
    expect(meta.title).toBe('Naked pair: a Pidoku solving technique');
    expect(meta.description).toMatch(/^Two cells/);
  });

  it("doesn't index the player's own pages, share links or unknown addresses", () => {
    expect(pageMeta('/me/stats')).toMatchObject({ title: 'Your stats · Pidoku', index: false });
    expect(pageMeta('/p/ABC123')).toMatchObject({ title: 'Puzzle · Pidoku', index: false });
    expect(pageMeta('/practice/NAKED_PAIR/drill')).toMatchObject({ title: 'Drill · Pidoku', index: false });
    expect(pageMeta('/practice/NOT_A_TECHNIQUE')).toMatchObject({ title: 'Page not found · Pidoku', index: false });
    expect(pageMeta('/nope')).toMatchObject({ title: 'Page not found · Pidoku', index: false });
  });

  it('ignores a trailing slash', () => {
    expect(pageMeta('/tutorial/')).toBe(pageMeta('/tutorial'));
  });
});

describe('canonicalUrl', () => {
  it('points indexed pages at pidoku.web.app, without a trailing slash', () => {
    expect(canonicalUrl('/')).toBe(`${SITE_URL}/`);
    expect(canonicalUrl('/practice/')).toBe(`${SITE_URL}/practice`);
    expect(canonicalUrl('/practice/X_WING')).toBe(`${SITE_URL}/practice/X_WING`);
  });

  it('gives pages that are not indexed none', () => {
    expect(canonicalUrl('/me')).toBeNull();
  });
});
