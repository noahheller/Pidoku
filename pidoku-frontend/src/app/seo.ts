import { strategyInfo } from '../game/strategies';
import { lessonText } from '../practice/lessonText';
import { LESSON_TECHNIQUES } from '../practice/practice';

/**
 * What search engines are told about each page: its title, description and canonical address,
 * and whether to index it at all.
 *
 * The public pages (home, how to play, practice and its lessons, privacy) are rendered to their own
 * HTML at build time (scripts/prerender.mjs), with this head, so they're indexed with real content
 * even by crawlers that don't run JavaScript. Every other page is the player's own (their stats,
 * friends, a share link's puzzle) or thin (a day's leaderboard), so it's marked noindex, here for
 * the browser and with an `X-Robots-Tag` header in firebase.json. seo.test.ts checks firebase.json
 * against the routes in App.tsx.
 */

/** The canonical host. pidoku.web.app and pidoku.firebaseapp.com serve the same site; canonical links point here. */
export const SITE_URL = 'https://pidoku.com';

export interface PageMeta {
  title: string;
  description: string;
  /** Whether search engines may index it. Only pages prerendered at build time are. */
  index: boolean;
}

const HOME: PageMeta = {
  title: 'Pidoku: Sudoku with the digits of π',
  description:
    'Pidoku is a free daily puzzle game: Sudoku where every row, column and box holds the first nine digits of pi, 3 1 4 1 5 9 2 6 5. Five new puzzles every day. Race your friends.',
  index: true,
};

const PUBLIC: Record<string, PageMeta> = {
  '/': HOME,
  '/tutorial': {
    title: 'How to play Pidoku',
    description:
      'Learn Pidoku in a couple of minutes: Sudoku where every row, column and box holds 3 1 4 1 5 9 2 6 5, so 1 and 5 appear twice and 7 and 8 never. A short guided puzzle.',
    index: true,
  },
  '/practice': {
    title: 'Pidoku solving techniques: free lessons',
    description:
      'Free lessons on the techniques that solve Pidoku, from hidden singles to wings, each with a worked example and boards to try. Sudoku strategies, adapted for π’s doubled 1s and 5s.',
    index: true,
  },
  '/practice/intro': {
    title: 'Reading the board · Pidoku practice',
    description: 'What the notes and the shading on a Pidoku practice board mean, and how to answer a lesson’s boards and drills.',
    index: true,
  },
  '/privacy': {
    title: 'Privacy · Pidoku',
    description: 'What Pidoku keeps about players, who sees it, and how to delete it. No ads, no third-party analytics, no tracking cookies.',
    index: true,
  },
};

/** The address of each practice lesson, e.g. `/practice/NAKED_PAIR`. */
export function lessonPath(strategy: string): string {
  return `/practice/${strategy}`;
}

function lessonMeta(strategy: string): PageMeta {
  const name = strategyInfo(strategy)!.name;
  const text = lessonText(strategy);
  const about = text ? `${text.summary} ${text.idea}` : strategyInfo(strategy)!.lookFor;
  return {
    title: `${name}: a Pidoku solving technique`,
    description: `${about} A free lesson with a worked example and boards to try.`,
    index: true,
  };
}

/** The pages rendered to HTML at build time, and in the sitemap. */
export const INDEXED_PATHS: readonly string[] = [...Object.keys(PUBLIC), ...LESSON_TECHNIQUES.map((t) => lessonPath(t.strategy))];

/** Titles for the pages that aren't indexed, shown in the browser's tab. */
const PRIVATE_TITLES: [RegExp, string][] = [
  [/^\/me\/stats$/, 'Your stats'],
  [/^\/me\/stats\/lab$/, 'The Lab'],
  [/^\/me\/patterns$/, 'Your patterns'],
  [/^\/me\/look$/, 'Look & feel'],
  [/^\/me\/support$/, 'Support Pidoku'],
  [/^\/me\/account$/, 'Account & privacy'],
  [/^\/me$/, 'You'],
  [/^\/friends$/, 'Friends'],
  [/^\/f\//, 'Add a friend'],
  [/^\/party$/, 'Host a party'],
  [/^\/r\//, 'Party'],
  [/^\/(players|friends)\//, 'Player'],
  [/^\/leaderboard\//, 'Leaderboards'],
  [/^\/practice\/combos\//, 'Combo lesson'],
  [/^\/practice\/[^/]+\/drill$/, 'Drill'],
  [/^\/(p|local)\//, 'Puzzle'],
];

/** The title for a page that doesn't exist. */
export const NOT_FOUND_TITLE = 'Page not found';

/** What a page tells search engines and shows in the tab, by its path. */
export function pageMeta(pathname: string): PageMeta {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const known = PUBLIC[path];
  if (known) return known;
  const lesson = /^\/practice\/([^/]+)$/.exec(path)?.[1];
  if (lesson && LESSON_TECHNIQUES.some((t) => t.strategy === lesson)) return lessonMeta(lesson);
  const title = PRIVATE_TITLES.find(([pattern]) => pattern.test(path))?.[1] ?? NOT_FOUND_TITLE;
  return { title: `${title} · Pidoku`, description: HOME.description, index: false };
}

/** The page's canonical address, or null for a page that isn't indexed. */
export function canonicalUrl(pathname: string): string | null {
  return pageMeta(pathname).index ? SITE_URL + (pathname === '/' ? '/' : pathname.replace(/\/+$/, '')) : null;
}

/**
 * Brings the document's head in line with the page: title, description, link previews' title and
 * description, the canonical link and the robots tag. index.html has the home page's to start with.
 */
export function applyPageMeta(doc: Document, pathname: string): void {
  const meta = pageMeta(pathname);
  doc.title = meta.title;
  setMeta(doc, 'name', 'description', meta.description);
  setMeta(doc, 'property', 'og:title', meta.title);
  setMeta(doc, 'property', 'og:description', meta.description);
  setMeta(doc, 'name', 'robots', meta.index ? null : 'noindex');
  const canonical = canonicalUrl(pathname);
  let link = doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonical === null) {
    link?.remove();
  } else {
    if (!link) {
      link = doc.createElement('link');
      link.rel = 'canonical';
      doc.head.append(link);
    }
    link.href = canonical;
  }
}

function setMeta(doc: Document, attribute: 'name' | 'property', key: string, content: string | null): void {
  let tag = doc.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (content === null) {
    tag?.remove();
    return;
  }
  if (!tag) {
    tag = doc.createElement('meta');
    tag.setAttribute(attribute, key);
    doc.head.append(tag);
  }
  tag.content = content;
}
