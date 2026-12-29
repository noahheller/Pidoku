import { createElement, type ComponentType } from 'react';
import { forgetReload } from './loadPage';
import { OnDemand, type PageOnDemand } from './OnDemand';

/**
 * The pages that load when they're opened rather than with the home screen, to keep that small. A feature's
 * pages come in one file, so going from one to the next doesn't wait again.
 *
 * Home, puzzles, the tutorial and the privacy page aren't here: they're what people arrive on, and all but
 * the puzzles are prerendered, so a spinner would replace a page that's already on screen.
 */

/** A file of pages, and what makes each of them a component that loads it. */
function pageFile<Pages>(load: () => Promise<Pages>) {
  let loaded: Pages | null = null;
  const loadFile = () => load().then((pages) => (loaded = pages));
  function page<Props extends object>(pick: (pages: Pages) => ComponentType<Props>): ComponentType<Props> {
    const onDemand: PageOnDemand<Props> = { load: loadFile, loaded: () => loaded && pick(loaded) };
    return (props) => createElement(OnDemand<Props>, { page: onDemand, props });
  }
  return { load: loadFile, page };
}

const breakdown = pageFile(() => import('../breakdown/BreakdownPage'));
export const BreakdownPage = breakdown.page((m) => m.BreakdownPage);

const friends = pageFile(() => import('../friends/pages'));
export const AddFriendPage = friends.page((m) => m.AddFriendPage);
export const FriendsPage = friends.page((m) => m.FriendsPage);

const leaderboard = pageFile(() => import('../leaderboard/LeaderboardPage'));
export const LeaderboardPage = leaderboard.page((m) => m.LeaderboardPage);

const party = pageFile(() => import('../party/pages'));
export const NewPartyPage = party.page((m) => m.NewPartyPage);
export const PartyPage = party.page((m) => m.PartyPage);

const practice = pageFile(() => import('../practice/pages'));
export const ComboPage = practice.page((m) => m.ComboPage);
export const DrillPage = practice.page((m) => m.DrillPage);
export const LessonPage = practice.page((m) => m.LessonPage);
export const PracticeIntroPage = practice.page((m) => m.PracticeIntroPage);
export const PracticePage = practice.page((m) => m.PracticePage);
/**
 * Loads practice, with its bundled lessons. Its pages are prerendered, so prerender/entry.tsx calls it first, and
 * so does main.tsx before the first render of a practice address: that render is then the page itself, not a
 * spinner over it. This doesn't go through `loadPage`, so it forgets the reload itself.
 */
export const loadPractice = () => practice.load().then(forgetReload);

const profile = pageFile(() => import('../profile/PlayerPage'));
export const PlayerPage = profile.page((m) => m.PlayerPage);

const stats = pageFile(() => import('../stats/StatsPage'));
export const StatsPage = stats.page((m) => m.StatsPage);

// For supporters, as the Lab is: separate files, so that nobody else loads them with their stats.
const patterns = pageFile(() => import('../stats/PatternsPage'));
export const PatternsPage = patterns.page((m) => m.PatternsPage);
const lab = pageFile(() => import('../stats/lab/LabPage'));
export const LabPage = lab.page((m) => m.LabPage);

const you = pageFile(() => import('../you/pages'));
export const AccountPage = you.page((m) => m.AccountPage);
export const LookAndFeelPage = you.page((m) => m.LookAndFeelPage);
export const SupportPage = you.page((m) => m.SupportPage);
export const YouPage = you.page((m) => m.YouPage);
