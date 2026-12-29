import { ChevronRight, History as HistoryIcon, Swords, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useAction } from '../api/useAction';
import { useLoad } from '../api/useLoad';
import { dailyLabel } from '../game/daily';
import { formatDate, formatPenalty, formatTime, nameOrAnonymous } from '../game/format';
import { formatGap } from '../leaderboard/leaderboardStats';
import type { OnPlay } from '../play/opening';
import { historyShownTo } from '../player/visibility';
import { LoadStatus } from '../ui/LoadStatus';
import { Spinner } from '../ui/Spinner';
import { Switch } from '../ui/Switch';
import { fetchHistory, type HistoryEntry, type PlayerProfile } from './api';
import { challengeFrom, versus, type HistoryOwner } from './history';
import { SolveTime } from './SolveTime';
import { VisibilityLine } from './VisibilityLine';

/**
 * Every puzzle the player has solved, newest first, a page at a time, if they show it to this
 * player. "In common" keeps the ones this player or their friends have solved too. Opening one of
 * someone else's puzzles puts their time up to beat.
 */
export function PuzzleHistory({ profile, onPlay }: { profile: PlayerProfile; onPlay: OnPlay }) {
  const [inCommon, setInCommon] = useState(false);
  const visible = profile.historyVisible;
  const name = nameOrAnonymous(profile.displayName);

  return (
    <section className="card border border-base-300 bg-base-100 shadow-sm" aria-labelledby="history-title">
      <div className="card-body gap-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="history-title" className="flex items-center gap-1.5 font-semibold">
            <HistoryIcon className="size-4 text-primary" aria-hidden="true" /> Puzzle history
          </h2>
          {visible && (
            <Switch
              label="Which puzzles"
              options={[
                ['all', 'All'],
                ['common', 'In common'],
              ]}
              value={inCommon ? 'common' : 'all'}
              onChange={(v) => setInCommon(v === 'common')}
            />
          )}
        </div>
        {!visible ? (
          <p className="text-sm text-base-content/60 wrap-anywhere">
            {profile.historyVisibility === 'friends' ? `${name} only shows their puzzle history to friends.` : `${name} keeps their puzzle history to themselves.`}
          </p>
        ) : (
          <>
            <HistoryCaption profile={profile} inCommon={inCommon} />
            {/* key starts the list over for another tab or player, a page still on its way included. */}
            <HistoryList key={`${profile.id}/${inCommon}`} profile={profile} inCommon={inCommon} onPlay={onPlay} />
          </>
        )}
      </div>
    </section>
  );
}

/** One tab's puzzles, as many pages as the player has asked for. */
function HistoryList({ profile, inCommon, onPlay }: { profile: PlayerProfile; inCommon: boolean; onPlay: OnPlay }) {
  const { state, reload, update } = useLoad('history', (signal) => fetchHistory(profile.id, { inCommon }, signal));
  const { busy, error, run } = useAction();
  if (state.status !== 'loaded') return <LoadStatus state={state} onRetry={reload} />;

  const { entries, hasMore } = state.value;
  const owner: HistoryOwner = { displayName: profile.displayName, you: profile.you, friend: profile.friendsSince !== null };
  const loadMore = () =>
    run(() =>
      fetchHistory(profile.id, { offset: entries.length, inCommon }).then((page) => update((h) => ({ entries: [...h.entries, ...page.entries], hasMore: page.hasMore }))),
    );
  return (
    <>
      {entries.length === 0 ? (
        <EmptyHistory profile={profile} inCommon={inCommon} />
      ) : (
        <ul className="grid gap-2" aria-label={profile.you ? 'Puzzles you solved' : `Puzzles ${nameOrAnonymous(profile.displayName)} solved`}>
          {entries.map((entry) => (
            <li key={entry.puzzle.id}>
              <HistoryRow entry={entry} owner={owner} onPlay={onPlay} />
            </li>
          ))}
        </ul>
      )}
      {hasMore && (
        <button type="button" className="btn btn-plain btn-sm w-fit" onClick={loadMore} disabled={busy}>
          {busy && <Spinner />}
          {error ? "Couldn't load more. Try again" : 'Show more'}
        </button>
      )}
    </>
  );
}

/** What the tab shows, and on the player's own profile who else can see it. */
function HistoryCaption({ profile, inCommon }: { profile: PlayerProfile; inCommon: boolean }) {
  if (inCommon) {
    return <p className="text-sm text-base-content/60">{profile.you ? 'Puzzles a friend has solved too.' : 'Puzzles you or your friends have solved too.'}</p>;
  }
  if (!profile.you) return null;
  return <VisibilityLine lead="Seen by:" visibility={historyShownTo(profile.visibility, profile.historyVisibility)} />;
}

function EmptyHistory({ profile, inCommon }: { profile: PlayerProfile; inCommon: boolean }) {
  const name = nameOrAnonymous(profile.displayName);
  if (!inCommon) {
    return <p className="text-sm text-base-content/60 wrap-anywhere">{profile.you ? "You haven't solved a puzzle yet." : `${name} hasn't solved a puzzle yet.`}</p>;
  }
  return (
    <p className="text-sm text-base-content/60 wrap-anywhere">
      {profile.you ? "None of your friends has solved one of your puzzles yet." : `You and your friends haven't solved any of ${name}'s puzzles yet.`}{' '}
      <Link to="/friends" className="link link-primary inline-flex items-center gap-1">
        <UserPlus className="size-4" aria-hidden="true" /> Add friends
      </Link>
    </p>
  );
}

/**
 * One solved puzzle: what it is, the owner's time, and the player's and their friends' times on
 * it. The whole row opens the puzzle.
 */
function HistoryRow({ entry, owner, onPlay }: { entry: HistoryEntry; owner: HistoryOwner; onPlay: OnPlay }) {
  const { puzzle, solve, others } = entry;
  const challenge = challengeFrom(entry, owner);
  const vs = owner.you ? null : versus(entry);
  const date = puzzle.dailyDate;
  const solvedOn = new Date(solve.completedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

  return (
    <button
      type="button"
      className="grid w-full cursor-pointer grid-cols-1 gap-1.5 rounded-box border border-base-300 p-3 text-left transition hover:border-primary focus-visible:outline-2 focus-visible:outline-primary"
      onClick={() => onPlay(puzzle, { timeToBeat: challenge })}
    >
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="grid">
          <span className="font-semibold">
            {puzzle.difficulty} <span className="font-normal text-base-content/60">· {date ? `${dailyLabel(date) || 'Daily · '}${formatDate(date)}` : 'Random'}</span>
          </span>
          <span className="text-xs text-base-content/60">Solved {solvedOn}</span>
        </span>{' '}
        <span className="flex items-center gap-2 text-sm">
          <SolveTime solve={solve} />
        </span>
      </span>
      {others.length > 0 && (
        <span className="flex flex-wrap gap-1.5">
          {others.map((o) => (
            <span key={o.playerId} className={`flex max-w-full items-center gap-1 rounded-field px-2 py-0.5 text-xs ${o.you ? 'bg-primary/10 font-semibold' : 'bg-base-200'}`}>
              <span className={`truncate ${o.displayName || o.you ? '' : 'italic'}`}>{o.you ? 'You' : nameOrAnonymous(o.displayName)}</span>{' '}
              <span className="shrink-0 tabular-nums">
                {formatTime(o.elapsedMs)}
                {o.penaltyMs > 0 && <span className="text-warning"> {formatPenalty(o.penaltyMs)}</span>}
              </span>
              {o.you && vs && ' '}
              {o.you && vs && (
                <span className={vs.outcome === 'faster' ? 'text-success' : vs.outcome === 'slower' ? 'text-base-content/60' : ''}>
                  · {vs.outcome === 'tied' ? 'tied' : `${formatGap(vs.byMs)} ${vs.outcome}`}
                </span>
              )}
            </span>
          ))}
        </span>
      )}{' '}
      <span className="flex items-center gap-1 text-xs font-semibold text-primary">
        {challenge ? (
          <>
            <Swords className="size-3.5 shrink-0" aria-hidden="true" /> <span className="truncate">Try to beat {owner.displayName ?? 'their time'}</span>
          </>
        ) : (
          <>
            Open puzzle <ChevronRight className="size-3.5" aria-hidden="true" />
          </>
        )}
      </span>
    </button>
  );
}
