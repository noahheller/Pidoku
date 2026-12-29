import { Route, Routes } from 'react-router';
import { BreakdownPage } from '../breakdown/BreakdownPage';
import { AddFriendPage } from '../friends/AddFriendPage';
import { FriendsPage } from '../friends/FriendsPage';
import { PuzzlePicker } from '../home/PuzzlePicker';
import { useRecentPuzzles } from '../home/useRecentPuzzles';
import { LeaderboardPage } from '../leaderboard/LeaderboardPage';
import { NewPartyPage } from '../party/NewPartyPage';
import { PartyPage } from '../party/PartyPage';
import { LocalPuzzlePage } from '../play/LocalPuzzlePage';
import { SharedPuzzlePage } from '../play/SharedPuzzlePage';
import { PlayerPage } from '../profile/PlayerPage';
import { bundledPuzzles } from '../puzzles';
import { PatternsPage } from '../stats/PatternsPage';
import { StatsPage } from '../stats/StatsPage';
import { TutorialPage } from '../tutorial/TutorialPage';
import { AccountPage } from '../you/AccountPage';
import { LookAndFeelPage } from '../you/LookAndFeel';
import { SupportPage } from '../you/Support';
import { YouPage } from '../you/YouPage';
import { ComboPage, DrillPage, LabPage, LessonPage, PracticeIntroPage, PracticePage } from './lazyPages';
import { MovedBanner, MoveScreen } from './MoveScreen';
import { NotFoundPage } from './NotFoundPage';
import { PrivacyPage } from './PrivacyPage';
import { useDomainMove } from './useDomainMove';
import { usePageMeta } from './usePageMeta';
import { useScrollToTopOnNewPage } from './useScrollToTopOnNewPage';
import { useSendPending } from './useSendPending';
import { useShareArrival } from './useShareArrival';
import { useSupporterCheck } from './useSupporterCheck';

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
  const { recent, play } = useRecentPuzzles();
  useShareArrival();
  useSupporterCheck();
  useScrollToTopOnNewPage();
  usePageMeta();
  const move = useDomainMove();
  // Last, so that a visit useShareArrival counts goes with what's sent now.
  useSendPending();

  // An anonymous player on the old address can't use the app until they've moved (MoveScreen.tsx).
  if (move === 'ask') return <MoveScreen />;

  return (
    <>
      <MovedBanner />
      <Routes>
        <Route path="/" element={<PuzzlePicker bundled={bundledPuzzles} recent={recent} onPlay={play} />} />
        <Route path="/p/:shareCode" element={<SharedPuzzlePage />} />
        <Route path="/p/:shareCode/breakdown" element={<BreakdownPage />} />
        <Route path="/local/:id" element={<LocalPuzzlePage puzzles={[...bundledPuzzles, ...recent]} />} />
        <Route path="/leaderboard/:date" element={<LeaderboardPage />} />
        <Route path="/friends" element={<FriendsPage />} />
        <Route path="/me" element={<YouPage />} />
        <Route path="/me/stats" element={<StatsPage />} />
        <Route path="/me/stats/lab" element={<LabPage />} />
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

export default App;
