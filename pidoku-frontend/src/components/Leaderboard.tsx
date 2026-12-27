import { ChevronDown, ChevronRight, CloudOff, Coffee, Lightbulb, Sparkles, Target, UserPlus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { fetchLeaderboard, fetchPuzzleLeaderboard, type Leaderboard, type LeaderboardEntry } from '../api/client';
import { useLoad } from '../api/useLoad';
import type { Difficulty } from '../game/difficulty';
import { formatPenalty, formatTime } from '../game/format';
import { rankedMs } from '../game/penalties';
import { gapLine, photoFinishes, standing } from '../game/leaderboardStats';
import {
  loadLeaderboardRanking,
  loadLeaderboardScope,
  loadLeaderboardShowAutoNotes,
  saveLeaderboardRanking,
  saveLeaderboardScope,
  saveLeaderboardShowAutoNotes,
  type LeaderboardRanking,
  type LeaderboardScope,
} from '../game/storage';
import { PlayerActions } from './PlayerActions';
import { Failed } from './SubPage';

/** Which puzzle's board: a daily by its date and difficulty, or any puzzle by its share code. */
export type LeaderboardSource = { date: string; difficulty: Difficulty } | { shareCode: string };

type LeaderboardViewProps = LeaderboardSource & { title?: string };

/**
 * One puzzle's leaderboard: a daily's, or any shared puzzle's (challenge links). Two switches, both remembered: whose times (everyone or friends), and
 * how they're ranked (fastest overall, with time added for mistakes and hints, or clean: only
 * solves with no mistakes and no hints). On Expert and Fiendish a third, also remembered: whether
 * other players' solves that used Auto notes are shown (hidden by default; the player's own always is).
 * Each player's first solve counts, timed by the game's clock (which pauses while they're away).
 */
export function LeaderboardView({ title, ...source }: LeaderboardViewProps) {
  const [scope, setScope] = useState<LeaderboardScope>(loadLeaderboardScope);
  const [ranking, setRanking] = useState<LeaderboardRanking>(loadLeaderboardRanking);
  const [showAutoNotes, setShowAutoNotes] = useState(loadLeaderboardShowAutoNotes);
  const filter = { friendsOnly: scope === 'friends', cleanOnly: ranking === 'clean', autoNotes: showAutoNotes };
  const which = 'shareCode' in source ? source.shareCode : `${source.date}/${source.difficulty}`;
  const { state, reload } = useLoad(`${which}/${scope}/${ranking}/${showAutoNotes}`, (signal) =>
    'shareCode' in source ? fetchPuzzleLeaderboard(source.shareCode, filter, signal) : fetchLeaderboard(source.date, source.difficulty, filter, signal),
  );
  // Auto notes only exist on Expert and Fiendish; a shared puzzle's difficulty comes with its board.
  const difficulty = 'difficulty' in source ? source.difficulty : state.status === 'loaded' ? state.value.difficulty : null;
  const autoNotesPossible = difficulty === 'expert' || difficulty === 'fiendish';

  return (
    <div className="grid gap-3">
      {title && <h3 className="font-semibold">{title}</h3>}
      <div className="flex flex-wrap items-center gap-2">
        <Switch
          label="Whose times"
          options={[
            ['everyone', 'Everyone'],
            ['friends', 'Friends'],
          ]}
          value={scope}
          onChange={(s) => {
            setScope(s);
            saveLeaderboardScope(s);
          }}
        />
        <Switch
          label="Ranking"
          options={[
            ['fastest', 'Fastest'],
            ['clean', 'Clean'],
          ]}
          value={ranking}
          onChange={(r) => {
            setRanking(r);
            saveLeaderboardRanking(r);
          }}
        />
        {autoNotesPossible && (
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="toggle toggle-sm toggle-primary"
              checked={showAutoNotes}
              onChange={(e) => {
                setShowAutoNotes(e.target.checked);
                saveLeaderboardShowAutoNotes(e.target.checked);
              }}
            />
            Show Auto notes solves
          </label>
        )}
      </div>
      <p className="text-xs text-base-content/60">
        {ranking === 'clean' ? 'Only solves with no mistakes and no hints, fastest first.' : 'Fastest time, plus penalties: 12 s for one mistake, 48 s for two, 1:48 for three…, and up to 90 s per hint.'}
      </p>

      {state.status === 'loading' && <Skeleton />}
      {state.status === 'failed' && <Failed message={state.message} onRetry={reload} />}
      {state.status === 'loaded' && <Board board={state.value} />}
    </div>
  );
}

/** A row of tabs choosing one of a few options. */
export function Switch<T extends string>({ label, options, value, onChange }: { label: string; options: [T, string][]; value: T; onChange: (value: T) => void }) {
  return (
    <div role="tablist" aria-label={label} className="tabs tabs-box tabs-sm">
      {options.map(([option, text]) => (
        <button key={option} type="button" role="tab" aria-selected={value === option} className={`tab ${value === option ? 'tab-active' : ''}`} onClick={() => onChange(option)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function Board({ board }: { board: Leaderboard }) {
  if (board.total === 0) {
    const what = without(board);
    return board.friendsOnly ? (
      <p className="text-sm text-base-content/60">
        None of your friends has solved this one{what} yet.{' '}
        <Link to="/friends" className="link link-primary inline-flex items-center gap-1">
          <UserPlus className="size-4" aria-hidden="true" /> Add friends
        </Link>
      </p>
    ) : (
      <p className="text-sm text-base-content/60">No one has solved this one{what} yet. Be the first!</p>
    );
  }
  const youBeyondTop = board.you !== null && !board.entries.some((e) => e.you);
  const close = photoFinishes(board.entries);
  const where = standing(board);
  const gap = gapLine(board);

  return (
    <div className="grid gap-2">
      {(where || gap) && (
        <div className="rounded-box bg-primary/10 px-3 py-2 text-sm">
          {where && <p className="font-semibold">{where}</p>}
          {gap && <p className="text-base-content/70">{gap}</p>}
        </div>
      )}
      <ColumnHeads withPenalty={!board.cleanOnly} />
      <ol className="grid gap-1" aria-label={`${board.friendsOnly ? 'Friends' : 'Everyone'}, ${board.cleanOnly ? 'clean solves' : 'fastest'} first`}>
        {board.entries.map((entry, i) => (
          <Row key={i} entry={entry} photoFinish={close.has(i)} showClean={!board.cleanOnly} withPenalty={!board.cleanOnly} />
        ))}
      </ol>
      {youBeyondTop && (
        <>
          <p className="text-center text-base-content/40" aria-hidden="true">
            ⋮
          </p>
          <ol aria-label="Your place">
            <Row entry={board.you!} photoFinish={false} showClean={!board.cleanOnly} withPenalty={!board.cleanOnly} />
          </ol>
        </>
      )}
      <Highlights board={board} />
      {board.signInToRank && board.you && (
        <p className="text-sm text-base-content/70">
          Only you and your friends can see your time here. Sign in with Google to show up on the leaderboard for everyone.
        </p>
      )}
      <p className="text-xs text-base-content/60">
        {board.total} {board.total === 1 ? 'player has' : 'players have'} solved it{without(board)}. Each player's first solve counts. Times are time spent on the puzzle: the clock pauses while a player is away.
      </p>
      {board.friendsOnly && board.total === 1 && board.you && (
        <p className="text-sm text-base-content/60">
          <Link to="/friends" className="link link-primary">
            Add friends
          </Link>{' '}
          to see how you compare.
        </p>
      )}
    </div>
  );
}

/**
 * What the board's solves were made without, for "solved it…": mistakes and hints on the clean
 * ranking, and Auto notes while those are hidden (only Expert and Fiendish have them).
 */
function without(board: Leaderboard): string {
  const autoNotesHidden = !board.autoNotesShown && (board.difficulty === 'expert' || board.difficulty === 'fiendish');
  if (board.cleanOnly && autoNotesHidden) return ' without a mistake, a hint or Auto notes';
  if (board.cleanOnly) return ' without a mistake or a hint';
  return autoNotesHidden ? ' without Auto notes' : '';
}

/** The fastest clean solve: a line under the list, with what its badge means. */
function Highlights({ board }: { board: Leaderboard }) {
  const name = (e: LeaderboardEntry) => (e.you ? 'You' : (e.displayName ?? 'Anonymous'));
  const items: [string, ReactNode][] = [];
  // On the clean board the fastest clean solve is simply first place.
  if (board.fastestClean && !board.cleanOnly) {
    items.push(['clean', <><CleanIcon /> Fastest clean: {name(board.fastestClean)} {formatTime(board.fastestClean.elapsedMs)}</>]);
  }
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-base-content/70" aria-label="Highlights">
      {items.map(([key, item]) => (
        <li key={key} className="flex items-center gap-1">
          {item}
        </li>
      ))}
    </ul>
  );
}

function CleanIcon() {
  return <Target className="inline size-3.5 shrink-0 text-success" aria-hidden="true" />;
}

/**
 * Labels over the rows' time columns, laid out like a row's right end so they line up. Only for
 * sighted users: each time cell says what it is to a screen reader itself.
 */
function ColumnHeads({ withPenalty }: { withPenalty: boolean }) {
  return (
    <div className="flex items-end justify-end gap-2 px-2 text-xs leading-tight text-base-content/60 sm:gap-3" aria-hidden="true">
      <span className="w-14 text-right">{withPenalty ? 'Raw' : 'Time'}</span>
      {withPenalty && <span className="w-14 text-right">With penalty</span>}
      <span className="size-4 shrink-0" />
    </div>
  );
}

/**
 * One ranked solve. On the fastest board it shows two times: the raw time on the game's clock, and
 * that plus the penalties for mistakes and hints, which is what's ranked. On the clean board there
 * are no penalties, so just the one.
 */
function Row({ entry, photoFinish, showClean, withPenalty }: { entry: LeaderboardEntry; photoFinish: boolean; showClean: boolean; withPenalty: boolean }) {
  const medal = entry.rank <= 3 ? ['bg-warning/25', 'bg-base-300', 'bg-orange-300/30'][entry.rank - 1] : 'bg-transparent';
  // Someone else's row opens what the viewer can do about them: their profile, a friend request.
  const [open, setOpen] = useState(false);
  const interactive = entry.you ? entry.profileId !== null : true;
  return (
    <li
      className={`relative flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-field px-2 py-1.5 sm:gap-x-3 ${entry.you ? 'bg-primary/10 ring-1 ring-primary/40' : ''} ${interactive ? 'transition hover:bg-base-200' : ''} ${open ? 'bg-base-200' : ''}`}
    >
      <span className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums ${medal}`}>{entry.rank}</span>
      {/* w-0: the name takes only the room left over. Without it, its full unwrapped width (badges
          and all) counts toward the page's minimum width, and long rows made phones zoom out. */}
      <span className="w-0 min-w-0 flex-1 truncate">
        {entry.you && entry.profileId !== null ? (
          <Link
            to={`/players/${entry.profileId}`}
            className="after:absolute after:inset-0 after:rounded-field after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-primary"
            aria-label="Your profile"
          >
            <Name entry={entry} />
          </Link>
        ) : !entry.you ? (
          <button
            type="button"
            className="cursor-pointer text-left after:absolute after:inset-0 after:rounded-field after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-primary"
            aria-expanded={open}
            aria-label={`${entry.displayName ?? 'Anonymous'}: profile and friend request`}
            onClick={() => setOpen((o) => !o)}
          >
            <Name entry={entry} />
          </button>
        ) : (
          <Name entry={entry} />
        )}
        {entry.friend && <span className="ml-2 badge badge-ghost badge-xs align-middle">friend</span>}
        {entry.supporter && <SupporterBadge />}
        {entry.you && <span className="ml-2 badge badge-primary badge-xs align-middle">you</span>}
        {showClean && entry.fastestClean && (
          <span className="ml-1.5 inline-flex align-middle" title="Fastest solve with no mistakes or hints">
            <CleanIcon />
            <span className="sr-only">Fastest clean solve</span>
          </span>
        )}
        {photoFinish && <span className="ml-2 badge badge-ghost badge-xs align-middle whitespace-nowrap">photo finish</span>}
        {entry.you && entry.displayName === null && (
          <Link to="/me" className="link link-primary relative z-10 ml-2 text-xs">
            Pick a name
          </Link>
        )}
      </span>
      {entry.late && (
        <span className="relative z-10 text-base-content/50" title="Sent late (offline at the time): the time is partly what their device reported">
          <CloudOff className="size-4" aria-hidden="true" />
          <span className="sr-only">Sent late</span>
        </span>
      )}
      <span
        className={`relative z-10 w-8 text-right text-sm tabular-nums ${entry.mistakes === 0 ? 'text-success' : 'text-base-content/60'}`}
        title={entry.mistakes === 0 ? 'No mistakes' : `${entry.mistakes} mistake${entry.mistakes === 1 ? '' : 's'}`}
      >
        {entry.mistakes === 0 ? '✓' : `${entry.mistakes}✗`}
      </span>
      {entry.hintsUsed > 0 && (
        <span className="relative z-10 text-warning" title={`${entry.hintsUsed} hint step${entry.hintsUsed === 1 ? '' : 's'}`}>
          <Lightbulb className="size-4" aria-hidden="true" />
          <span className="sr-only">Used hints</span>
        </span>
      )}
      {entry.autoNotesUsed && (
        <span className="relative z-10 text-info" title="Used Auto notes (no penalty)">
          <Sparkles className="size-4" aria-hidden="true" />
          <span className="sr-only">Used Auto notes</span>
        </span>
      )}
      <span className={`w-14 text-right tabular-nums ${withPenalty ? 'text-base-content/70' : 'font-semibold'}`}>
        {withPenalty && <span className="sr-only">Raw time </span>}
        {formatTime(entry.elapsedMs)}
      </span>
      {withPenalty && (
        <span
          className="relative z-10 w-14 text-right font-semibold tabular-nums"
          title={entry.penaltyMs > 0 ? `${formatPenalty(entry.penaltyMs)} for mistakes and hints` : 'No penalty'}
        >
          <span className="sr-only">With penalty </span>
          {formatTime(rankedMs(entry))}
        </span>
      )}
      {/* Same width either way, so the times stay in one column. */}
      {entry.you ? (
        <ChevronRight className={`size-4 shrink-0 ${entry.profileId !== null ? 'text-base-content/40' : 'invisible'}`} aria-hidden="true" />
      ) : (
        <ChevronDown className={`size-4 shrink-0 text-base-content/40 transition ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      )}
      {open && (
        <div className="relative z-10 basis-full pl-9">
          <PlayerActions player={entry} />
        </div>
      )}
    </li>
  );
}

/** A player who supports Pidoku on Ko-fi. Just a thank-you: it never changes the ranking. */
function SupporterBadge() {
  return (
    <span className="ml-1.5 inline-flex align-middle" title="Supports Pidoku on Ko-fi">
      <Coffee className="inline size-3.5 shrink-0 text-secondary" aria-hidden="true" />
      <span className="sr-only">Pidoku supporter</span>
    </span>
  );
}

function Name({ entry }: { entry: LeaderboardEntry }) {
  return entry.displayName ?? <span className="text-base-content/60 italic">Anonymous</span>;
}

function Skeleton() {
  return (
    <div className="grid gap-2" aria-busy="true" aria-label="Loading leaderboard">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-3 px-2 py-1.5">
          <span className="skeleton size-7 rounded-full" />
          <span className="skeleton h-4 flex-1" />
          <span className="skeleton h-4 w-14" />
          <span className="skeleton h-4 w-14" />
        </div>
      ))}
    </div>
  );
}
