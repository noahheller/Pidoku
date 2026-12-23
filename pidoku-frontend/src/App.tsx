import { lazy, Suspense, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType, useParams } from 'react-router';
import { existingIdToken } from './api/auth';
import { fetchByShareCode, fetchPlayer, fetchPuzzleLeaderboard } from './api/client';
import { sendPendingCompletions } from './api/completions';
import { flushEvents, recordEvent } from './api/events';
import { useLoad } from './api/useLoad';
import { Game } from './components/Game';
import { LeaderboardPage } from './components/LeaderboardPage';
import { PatternsPage } from './components/PatternsPage';
import { PlayerPage } from './components/PlayerPage';
import { PrivacyPage } from './components/PrivacyPage';
import { currentCosmetics, setSupporter } from './components/cosmetics';
import { AccountPage } from './components/AccountPage';
import { BreakdownPage } from './components/BreakdownPage';
import { MovedBanner, MoveScreen } from './components/DomainMove';
import { useDomainMove } from './components/useDomainMove';
import { AddFriendPage, FriendsPage } from './components/FriendsPage';
import { LookAndFeelPage } from './components/LookAndFeel';
import { NotFoundPage } from './components/NotFoundPage';
import { NewPartyPage } from './components/party/NewPartyPage';
import { PartyPage } from './components/party/PartyPage';
import { PuzzlePicker, type PlayOptions } from './components/PuzzlePicker';
import { StatsPage } from './components/StatsPage';
import { Failed, Loading } from './components/SubPage';
import { SupportPage } from './components/Support';
import { Tutorial } from './components/Tutorial';
import { YouPage } from './components/YouPage';
import { timeToBeat, type TimeToBeat } from './game/leaderboardStats';
import type { PuzzleDef } from './game/puzzleFile';
import { hasLockedChoice } from './game/cosmetics';
import { addRecent } from './game/recent';
import { clearProgress, clearResult, hasAccount, loadProgress, loadRecentPuzzles, saveRecentPuzzles } from './game/storage';
import { bundledPuzzles } from './puzzles';
import { loadedPractice, loadPractice } from './practiceLoader';
import { applyPageMeta } from './seo';

/** Whether this browser had never signed in when the page loaded, before anything here signs it in. */
const firstVisit = !hasAccount();

/**
 * Routes:
 * - `/`: the home screen.
 * - `/p/{shareCode}`: a puzzle from the API. This is the share link, so it works opened cold.
 * - `/local/{id}`: a puzzle that only exists in this browser (bundled, or loaded from a file).
 * - `/leaderboard/{date}?difficulty=hard`: a date's daily leaderboards.
 * - `/friends`: the player's friend code, adding a friend by theirs, and their friends.
 * - `/me`: "You": the player's name, and a menu of the pages below.
 * - `/me/stats`: the player's own stats per difficulty.
 * - `/me/stats/lab`: the Lab, for supporters: the learning curve, odds, and π from their own solves.
 * - `/me/patterns`: which techniques a supporter gets past on their own, and which hold them up.
 * - `/me/look`: Look & feel (board theme, ink, digits, solve celebration).
 * - `/me/support`: Support Pidoku (a tip on Ko-fi for a supporter badge).
 * - `/me/account`: Account & privacy (Google sign-in, profile visibility, deleting the account).
 * - `/players/{playerId}`: a player's streaks, best times, recent dailies and puzzle history:
 *   their own, a friend's, or a public one. `/friends/{playerId}` is its older address.
 * - `/f/{friendCode}`: a friend's invite link.
 * - `/party`: hosting a party (a race, or co-op), and `/r/{code}`: a party, from its lobby to its results.
 * - `/privacy`: what Pidoku keeps about players, and how to delete it.
 * - `/tutorial`: how to play, a short guided puzzle.
 * - `/practice`: practice mode, the techniques with a lesson each and the player's progress.
 * - `/practice/intro`: "Reading the board", what the notes and highlights mean and how to answer.
 * - `/practice/{strategy}`: a technique's lesson (e.g. `/practice/NAKED_PAIR`), free and offline.
 * - `/practice/{strategy}/drill`: drills of the technique from the API (a few a day, unlimited for supporters).
 * - `/practice/combos/{strategy}`: a combo lesson, the technique then the single it leaves (supporters, from the API).
 *
 * Any of them opened with `?ref=share` (share links carry it) records a share-link visit.
 *
 * The public ones (home, tutorial, practice, its intro and lessons, privacy) are prerendered to
 * their own HTML at build time; firebase.json serves app.html for the rest, and 404.html (the
 * NotFoundPage) with a 404 for any other address. seo.ts gives each its title and whether search
 * engines index it, and seo.test.ts checks firebase.json covers every route here.
 */
function App() {
  const [recent, setRecent] = useState(loadRecentPuzzles);
  const navigate = useNavigate();
  useShareArrival();
  useSupporterCheck();
  useScrollToTopOnNewPage();
  usePageMeta();
  const move = useDomainMove();

  // Solves the API couldn't be told about at the time (see api/completions.ts), and analytics
  // events waiting to be sent: try again now, and whenever the connection comes back.
  useEffect(() => {
    const send = () => {
      void sendPendingCompletions();
      void flushEvents();
    };
    send();
    window.addEventListener('online', send);
    return () => window.removeEventListener('online', send);
  }, []);

  // The puzzle rides along in the history entry, so opening it from the home screen doesn't fetch
  // it again. A share link opened cold has no state and fetches it. Every puzzle opened goes on
  // this browser's Recent list; the oldest drop off it, with their saved progress (but a daily's
  // is kept: it's what marks today's cards as solved).
  const play = (puzzle: PuzzleDef, { replay = false, notice = null, timeToBeat = null }: PlayOptions = {}) => {
    const { list, dropped } = addRecent(recent, puzzle);
    setRecent(list);
    saveRecentPuzzles(list);
    for (const old of dropped) {
      if (old.dailyDate) continue;
      clearProgress(old.id);
      clearResult(old.id);
    }
    const path = puzzle.shareCode ? `/p/${puzzle.shareCode}` : `/local/${encodeURIComponent(puzzle.id)}`;
    void navigate(path, { state: { puzzle, replay, notice, timeToBeat } satisfies HistoryState });
  };

  // An anonymous player on the old address can't use the app until they've moved (DomainMove.tsx).
  if (move === 'ask') return <MoveScreen />;

  return (
    <>
      <MovedBanner />
      <Routes>
        <Route
          path="/"
          element={
            <PuzzlePicker bundled={bundledPuzzles} recent={recent} onPlay={play} />
          }
        />
        <Route path="/p/:shareCode" element={<SharedPuzzle />} />
        <Route path="/p/:shareCode/breakdown" element={<BreakdownPage />} />
        <Route path="/local/:id" element={<LocalPuzzle puzzles={[...bundledPuzzles, ...recent]} />} />
        <Route path="/leaderboard/:date" element={<LeaderboardPage />} />
        <Route path="/friends" element={<FriendsPage />} />
        <Route path="/me" element={<YouPage />} />
        <Route path="/me/stats" element={<StatsPage />} />
        <Route path="/me/stats/lab" element={<Lab />} />
        <Route path="/me/patterns" element={<PatternsPage />} />
        <Route path="/me/look" element={<LookAndFeelPage />} />
        <Route path="/me/support" element={<SupportPage />} />
        <Route path="/me/account" element={<AccountPage />} />
        <Route path="/players/:id" element={<PlayerPage onPlay={play} />} />
        <Route path="/friends/:id" element={<PlayerPage onPlay={play} />} />
        <Route path="/f/:code" element={<AddFriendPage />} />
        <Route path="/party" element={<NewPartyPage />} />
        <Route path="/r/:code" element={<PartyPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/tutorial" element={<TutorialPage />} />
        <Route path="/practice" element={<PracticePage />} />
        <Route path="/practice/intro" element={<PracticeIntroPage />} />
        <Route path="/practice/combos/:strategy" element={<ComboPage />} />
        <Route path="/practice/:strategy" element={<LessonPage />} />
        <Route path="/practice/:strategy/drill" element={<DrillPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}

/**
 * A practice page: straight away once practice has loaded, otherwise on demand with a spinner.
 * Which of the two is picked once, when the page opens, so it isn't remounted (losing a lesson's
 * place) when practice finishes loading.
 */
function practicePage(name: 'PracticePage' | 'LessonPage' | 'DrillPage' | 'PracticeIntroPage' | 'ComboPage') {
  const OnDemand = lazy(() => loadPractice().then((m) => ({ default: m[name] })));
  return function PracticeRoute() {
    const [Loaded] = useState<ComponentType | null>(() => loadedPractice()?.[name] ?? null);
    return Loaded ? (
      <Loaded />
    ) : (
      <Lazy>
        <OnDemand />
      </Lazy>
    );
  };
}

const PracticePage = practicePage('PracticePage');
const LessonPage = practicePage('LessonPage');
const DrillPage = practicePage('DrillPage');
const PracticeIntroPage = practicePage('PracticeIntroPage');
const ComboPage = practicePage('ComboPage');

const LabPage = lazy(() => import('./components/lab/LabPage').then((m) => ({ default: m.LabPage })));

/** The Lab loads when it's opened: only supporters have it. */
function Lab() {
  return (
    <Lazy>
      <LabPage />
    </Lazy>
  );
}

/** A page loaded on demand, with a spinner until it's there. */
function Lazy({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-xl px-4 pt-4">
          <Loading />
        </main>
      }
    >
      {children}
    </Suspense>
  );
}

/** How to play, from the home screen: back there when it's done. */
function TutorialPage() {
  const exit = useExit();
  return <Tutorial onDone={exit} onBack={exit} doneLabel="Play today's puzzles" />;
}

/**
 * Supporter-only looks (game/cosmetics.ts) show from what this browser last heard, so they're
 * there straight away and offline. When some are chosen, asks the API once a visit whether the
 * badge is still there (it isn't for another player signed in here, say). Nobody else is asked:
 * a supporter picks their looks on /me/look, which says so itself.
 */
/**
 * Opens each new page at the top. The router keeps the scroll position, so a link near the bottom
 * of a long page (a combo card at the end of Practice) would otherwise open the next page scrolled
 * down. Firefox showed it; Chromium happens to reset the scroll while the next page is loading, so
 * the e2e tests (Chromium only) don't catch it. Back and forward (POP) are left alone, so going
 * back returns to where you were.
 */
function useScrollToTopOnNewPage() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  useEffect(() => {
    if (navigationType !== 'POP') window.scrollTo(0, 0);
  }, [pathname, navigationType]);
}

/** The tab's title, and what search engines are told about the page (seo.ts). */
function usePageMeta() {
  const { pathname } = useLocation();
  useEffect(() => applyPageMeta(document, pathname), [pathname]);
}

function useSupporterCheck() {
  useEffect(() => {
    if (!hasLockedChoice(currentCosmetics().chosen) || !hasAccount()) return;
    const controller = new AbortController();
    fetchPlayer(controller.signal)
      .then((player) => setSupporter(player.supporterSince !== null))
      .catch(() => {
        // Offline or the API's down: keep what was known.
      });
    return () => controller.abort();
  }, []);
}

let arrivalRecorded = false;

/**
 * Counts a visit from a share link (`?ref=share`, see shareUrl): whether a share brought someone
 * new is one of the questions analytics answers. The parameter is then dropped from the address,
 * so a reload or a link copied from the address bar doesn't count again.
 */
function useShareArrival() {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('ref') !== 'share') return;
    if (!arrivalRecorded) {
      arrivalRecorded = true;
      const shareCode = /^\/p\/([^/]+)/.exec(location.pathname)?.[1]?.toUpperCase() ?? null;
      recordEvent('share_arrival', { detail: { shareCode, newVisitor: firstVisit } });
    }
    params.delete('ref');
    const search = params.toString();
    void navigate({ pathname: location.pathname, search: search ? `?${search}` : '', hash: location.hash }, { replace: true, state: location.state as unknown });
  }, [location, navigate]);
}

/** What opening a puzzle from the home screen (or a profile) puts in the history entry. */
interface HistoryState {
  puzzle: PuzzleDef;
  replay?: boolean;
  notice?: string | null;
  /** Opened from someone's puzzle history: their solve, to race on a start screen. */
  timeToBeat?: TimeToBeat | null;
}

function useHistoryState(): Partial<HistoryState> {
  const state: unknown = useLocation().state;
  return typeof state === 'object' && state !== null ? (state as Partial<HistoryState>) : {};
}

function usePuzzleFromHistory(): PuzzleDef | null {
  return useHistoryState().puzzle ?? null;
}

/**
 * The replay flag and notice the puzzle was opened with, read once. They're then dropped from the
 * history entry, so reloading the page continues the game instead of restarting its clock again.
 */
function useOpenedWith(): { replay: boolean; notice: string | null } {
  const state = useHistoryState();
  const navigate = useNavigate();
  const location = useLocation();
  const [openedWith] = useState(() => ({ replay: state.replay === true, notice: state.notice ?? null }));
  useEffect(() => {
    if (state.replay || state.notice) void navigate(location, { replace: true, state: { puzzle: state.puzzle, timeToBeat: state.timeToBeat } });
  }, [state, navigate, location]);
  return openedWith;
}

/** Back to the home screen. */
function useExit(): () => void {
  const navigate = useNavigate();
  return () => void navigate('/');
}

/**
 * The time to beat for a challenge link: someone else's solve of a shared puzzle that isn't a
 * daily (a daily has its own start screen and leaderboard). Null when there's none, when the
 * player has already started it here, or when the leaderboard can't be fetched: the puzzle then
 * just opens, as it always did.
 */
async function challengeFor(puzzle: PuzzleDef, signal: AbortSignal): Promise<TimeToBeat | null> {
  if (puzzle.dailyDate || !puzzle.shareCode || loadProgress(puzzle.id) !== null) return null;
  const filter = { friendsOnly: false, cleanOnly: false };
  const [everyone, friends] = await Promise.all([
    fetchPuzzleLeaderboard(puzzle.shareCode, filter, signal).catch(() => null),
    // Friends only for a browser that's already signed in: no sign-in just to open a link.
    existingIdToken().then((token) => (token ? fetchPuzzleLeaderboard(puzzle.shareCode!, { ...filter, friendsOnly: true }, signal).catch(() => null) : null)),
  ]);
  return timeToBeat(everyone, friends);
}

function SharedPuzzle() {
  const { shareCode = '' } = useParams();
  const fromHistory = usePuzzleFromHistory();
  // Opened from someone's puzzle history: their time, rather than the leaderboard's. Once Start is
  // pressed the saved progress takes over, so it no longer shows.
  const historyChallenge = useHistoryState().timeToBeat ?? null;
  const { replay, notice } = useOpenedWith();
  const exit = useExit();
  const known = fromHistory?.shareCode?.toUpperCase() === shareCode.toUpperCase() ? fromHistory : null;
  // A puzzle that came with the link needs no fetching.
  const { state: fetched, reload } = useLoad(known ? null : shareCode, async (signal) => {
    const puzzle = await fetchByShareCode(shareCode, signal);
    return { puzzle, timeToBeat: await challengeFor(puzzle, signal) };
  });
  const opened = known ? { puzzle: known, timeToBeat: historyChallenge } : fetched.status === 'loaded' ? fetched.value : null;

  if (opened) {
    // key resets all game state when switching puzzles.
    return <Game key={opened.puzzle.id} puzzle={opened.puzzle} timeToBeat={opened.timeToBeat} replay={replay} notice={notice} onExit={exit} />;
  }
  return (
    <main className="mx-auto grid max-w-xl gap-4 px-4 pt-12">
      {fetched.status === 'failed' ? (
        <Failed message={fetched.message} onRetry={reload} />
      ) : (
        <p className="flex items-center gap-2 text-base-content/60" role="status">
          <span className="loading loading-spinner loading-sm" aria-hidden="true" /> Loading puzzle {shareCode.toUpperCase()}…
        </p>
      )}
      <Link to="/" className="link link-primary">
        Go to today's puzzles
      </Link>
    </main>
  );
}

function LocalPuzzle({ puzzles }: { puzzles: PuzzleDef[] }) {
  const { id = '' } = useParams();
  const fromHistory = usePuzzleFromHistory();
  const exit = useExit();
  const puzzle = puzzles.find((p) => p.id === id) ?? (fromHistory?.id === id ? fromHistory : null);
  // Only in another browser's storage, or removed since: nothing to show here.
  if (!puzzle) return <Navigate to="/" replace />;
  return <Game key={puzzle.id} puzzle={puzzle} onExit={exit} />;
}

export default App;
