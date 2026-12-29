import { Coffee, Flame, Lock, Target, Trophy } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ApiError } from '../api/http';
import { useLoad } from '../api/useLoad';
import { PlayerActions } from '../friends/PlayerActions';
import { dailyLabel } from '../game/daily';
import { DAILY_DIFFICULTIES } from '../game/difficulty';
import { formatDate, formatDay, formatTime, nameOrAnonymous } from '../game/format';
import type { OnPlay } from '../play/opening';
import { SignInCard } from '../player/SignInCard';
import { BackLink } from '../ui/BackLink';
import { LoadStatus } from '../ui/LoadStatus';
import { Tile } from '../ui/Tile';
import { fetchProfile, type PlayerProfile } from './api';
import { LessonBadges } from './LessonBadges';
import { PuzzleHistory } from './PuzzleHistory';
import { SolveTime } from './SolveTime';
import { VisibilityLine } from './VisibilityLine';

/**
 * `/players/{playerId}` (and `/friends/{playerId}`, its older address): a player's streaks,
 * totals, best times, last week of dailies and puzzle history. The player's own, a friend's, or a
 * public one; the server says which it may show, and whether the history is shown too. Someone
 * else's needs a Google sign-in, which it offers. A puzzle in someone else's history opens with
 * their time to beat.
 */
export function PlayerPage({ onPlay }: { onPlay: OnPlay }) {
  const { id = '' } = useParams();
  const playerId = Number(id);
  const { state, reload } = useLoad(id, (signal) => fetchProfile(playerId, signal));
  // Someone else's profile, and the player isn't signed in with Google.
  const signInNeeded = state.status === 'failed' && state.error instanceof ApiError && state.error.status === 403;

  return (
    <main className="mx-auto grid max-w-xl gap-5 px-4 pt-4 pb-16">
      <Back />
      {signInNeeded ? (
        <SignInNeeded onSignedIn={reload} />
      ) : (
        <LoadStatus state={state} onRetry={reload} />
      )}
      {state.status === 'loaded' && <Profile profile={state.value} onPlay={onPlay} />}
    </main>
  );
}

/** Back where the player came from (a leaderboard, their friends), or home when opened cold. */
function Back() {
  const navigate = useNavigate();
  const location = useLocation();
  // 'default' is the key of the first page loaded in this tab: there's nothing in the app to go back to.
  return location.key === 'default' ? <BackLink to="/" label="Back" /> : <BackLink label="Back" onClick={() => void navigate(-1)} />;
}

function SignInNeeded({ onSignedIn }: { onSignedIn: () => void }) {
  return (
    <SignInCard icon={Lock} title="Sign in to see profiles" wholePage onSignedIn={onSignedIn}>
      Other players' profiles are for players signed in with Google. Signing in also keeps your streak and times safe, and lets you play on any device.
    </SignInCard>
  );
}

function Subtitle({ profile }: { profile: PlayerProfile }) {
  if (profile.you) {
    return <VisibilityLine lead="Your profile ·" visibility={profile.visibility} />;
  }
  if (profile.friendsSince) {
    return <p className="text-sm text-base-content/60">Friends since {formatDay(profile.friendsSince)}</p>;
  }
  return <p className="text-sm text-base-content/60">Public profile</p>;
}

function Profile({ profile, onPlay }: { profile: PlayerProfile; onPlay: OnPlay }) {
  const name = nameOrAnonymous(profile.displayName);
  const cleanPercent = profile.dailiesSolved > 0 ? Math.round((profile.cleanSolves / profile.dailiesSolved) * 100) : null;
  const bests = DAILY_DIFFICULTIES.filter((d) => profile.bestTimes[d] !== undefined);

  return (
    <>
      <header className="grid gap-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className={`text-3xl font-bold wrap-anywhere ${profile.displayName ? '' : 'italic'}`}>{name}</h1>
          {profile.supporterSince && <SupporterPill since={profile.supporterSince} />}
        </div>
        <Subtitle profile={profile} />
        {/* Only players signed in with Google see others' profiles, so they may send a request. */}
        {!profile.you && profile.friendsSince === null && (
          <div className="pt-1">
            <PlayerActions player={{ displayName: profile.displayName, profileId: null, playerId: profile.id, friend: false }} />
          </div>
        )}
      </header>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile icon={<Flame className="size-4 text-warning" aria-hidden="true" />} label="Streak" value={`${profile.currentStreak}`} note={profile.currentStreak === 1 ? 'day' : 'days'} />
        <Tile icon={<Trophy className="size-4 text-warning" aria-hidden="true" />} label="Best streak" value={`${profile.bestStreak}`} note={profile.bestStreak === 1 ? 'day' : 'days'} />
        <Tile label="Dailies solved" value={`${profile.dailiesSolved}`} />
        <Tile icon={<Target className="size-4 text-success" aria-hidden="true" />} label="Clean" value={cleanPercent === null ? '–' : `${cleanPercent}%`} note="no mistakes or hints" />
      </dl>

      {bests.length > 0 && (
        <section className="card border border-base-300 bg-base-100 shadow-sm" aria-labelledby="bests-title">
          <div className="card-body gap-3 p-4 sm:p-5">
            <h2 id="bests-title" className="font-semibold">
              Best times
            </h2>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {bests.map((d) => (
                <li key={d} className="grid rounded-box bg-base-200 px-3 py-2">
                  <span className="text-xs font-semibold tracking-wide text-base-content/60 uppercase">{d}</span>
                  <span className="text-xl font-bold tabular-nums">{formatTime(profile.bestTimes[d]!)}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <LessonBadges profile={profile} />

      <ThisWeek profile={profile} name={name} />

      <PuzzleHistory profile={profile} onPlay={onPlay} />
    </>
  );
}

/** By the name of a player who supports Pidoku on Ko-fi. */
function SupporterPill({ since }: { since: string }) {
  const month = new Date(since).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return (
    <span className="badge badge-soft badge-secondary gap-1" title={`Has supported Pidoku on Ko-fi since ${month}`}>
      <Coffee className="size-3.5" aria-hidden="true" /> Supporter
    </span>
  );
}

/** The dailies they solved in the last week, by day. */
function ThisWeek({ profile, name }: { profile: PlayerProfile; name: string }) {
  const byDate = groupByDate(profile.recent);
  return (
    <section className="card border border-base-300 bg-base-100 shadow-sm" aria-labelledby="recent-title">
      <div className="card-body gap-3 p-4 sm:p-5">
        <h2 id="recent-title" className="font-semibold">
          This week
        </h2>
        {byDate.length === 0 ? (
          <p className="text-sm text-base-content/60">{profile.you ? "You haven't" : `${name} hasn't`} solved a daily this week.</p>
        ) : (
          <ul className="grid gap-3">
            {byDate.map(([date, solves]) => (
              <li key={date} className="grid gap-1">
                <Link to={`/leaderboard/${date}?difficulty=${solves[0].difficulty}`} className="link link-hover text-sm text-base-content/60">
                  {dailyLabel(date)}{formatDate(date)}
                </Link>
                <ul className="flex flex-wrap gap-2">
                  {solves.map((s) => (
                    <li key={s.difficulty} className="flex items-center gap-2 rounded-field bg-base-200 px-2.5 py-1 text-sm">
                      <span className="capitalize">{s.difficulty}</span>
                      <SolveTime solve={s} />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function groupByDate(recent: PlayerProfile['recent']): [string, PlayerProfile['recent']][] {
  const groups = new Map<string, PlayerProfile['recent']>();
  for (const solve of recent) groups.set(solve.date, [...(groups.get(solve.date) ?? []), solve]);
  return [...groups];
}
