import { Crown, EyeOff, Flag, Medal, PartyPopper, Puzzle, UserCheck, Users } from 'lucide-react';
import { Link } from 'react-router';
import type { PartyMember, PartyState } from '../../api/client';
import { formatPenalty, formatTime } from '../../game/format';
import { memberName, raceProgress, raceStanding } from '../../game/party';
import { PlayerActions } from '../PlayerActions';

function MemberBadges({ member }: { member: PartyMember }) {
  return (
    <>
      {member.host && (
        <span className="badge badge-ghost badge-sm" title="Host">
          <Crown className="size-3" aria-hidden="true" /> Host
        </span>
      )}
      {member.friend && (
        <span className="badge badge-ghost badge-sm" title="Your friend">
          <UserCheck className="size-3" aria-hidden="true" /> Friend
        </span>
      )}
    </>
  );
}

/** Who's in the lobby. */
export function LobbyMembers({ party }: { party: PartyState }) {
  return (
    <ul className="grid gap-2" aria-label="Players">
      {party.members.map((m, i) => (
        <li key={i} className="flex flex-wrap items-center gap-2 rounded-box bg-base-200 px-3 py-2">
          <span className={`font-medium ${m.displayName === null ? 'italic' : ''}`}>{memberName(m)}</span>
          <MemberBadges member={m} />
        </li>
      ))}
    </ul>
  );
}

/** How everyone is getting on while the party runs: a bar per racer, or digits placed per teammate. */
export function PartyProgress({ party }: { party: PartyState }) {
  const count = party.difficulties.length;
  const placedTotal = party.members.reduce((n, m) => n + (m.placed ?? 0), 0);
  return (
    <section className="grid gap-2" aria-label={party.mode === 'race' ? 'Race standings' : 'Team'}>
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-base-content/70">
        <Users className="size-4" aria-hidden="true" /> {party.mode === 'race' ? 'Standings' : 'Team'}
      </h2>
      <ul className="grid gap-2">
        {party.members.map((m, i) => {
          const percent = party.mode === 'race' ? raceProgress(m, count) : placedTotal === 0 ? 0 : Math.round(((m.placed ?? 0) / placedTotal) * 100);
          const status = party.mode === 'race' ? raceStanding(m, count) : `${m.placed ?? 0} digit${m.placed === 1 ? '' : 's'}${m.mistakes > 0 ? ` · ${m.mistakes} wrong` : ''}`;
          return (
            <li key={i} className={`grid gap-1 ${m.left ? 'opacity-60' : ''}`}>
              <div className="flex items-center gap-2 text-sm">
                <span className={`flex-1 truncate ${m.you ? 'font-semibold' : ''} ${m.displayName === null ? 'italic' : ''}`}>{memberName(m)}</span>
                {m.away && !m.left && m.rank === null && (
                  <span className="flex items-center gap-1 text-xs text-base-content/60" title="Not on the puzzle right now">
                    <EyeOff className="size-3.5" aria-hidden="true" /> away
                  </span>
                )}
                <span className="tabular-nums text-base-content/70">{status}</span>
              </div>
              <progress
                className={`progress h-2 ${m.rank !== null ? 'progress-success' : 'progress-primary'}`}
                value={percent}
                max={100}
                aria-label={`${memberName(m)}: ${status}`}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The race's or the team's results, with the puzzles to share or play again. */
export function PartyResults({ party }: { party: PartyState }) {
  return (
    <section className="card border border-base-300 bg-base-100 shadow-sm" aria-labelledby="results-title">
      <div className="card-body gap-4 p-4 sm:p-6">
        <h2 id="results-title" className="flex items-center gap-2 text-xl font-bold">
          <PartyPopper className="size-6 text-primary" aria-hidden="true" /> {party.mode === 'race' ? 'Race results' : 'Solved together'}
        </h2>
        {party.mode === 'race' ? <RaceResults party={party} /> : <CoopResults party={party} />}
        {party.shareCodes.length > 0 && (
          <div className="grid gap-1.5">
            <h3 className="text-sm font-semibold text-base-content/70">The puzzles</h3>
            <ul className="flex flex-wrap gap-2">
              {party.shareCodes.map((shareCode, i) => (
                <li key={shareCode}>
                  <Link to={`/p/${shareCode}`} className="btn btn-plain btn-sm">
                    <Puzzle className="size-4" aria-hidden="true" /> {party.difficulties[i][0].toUpperCase() + party.difficulties[i].slice(1)} · {shareCode}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Link to="/party" className="btn btn-primary w-fit">
          <PartyPopper className="size-4" aria-hidden="true" /> Host another party
        </Link>
      </div>
    </section>
  );
}

function RaceResults({ party }: { party: PartyState }) {
  return (
    <ol className="grid gap-3" aria-label="Finishing order">
      {party.members.map((m, i) => (
        <li key={i} className="grid gap-1 rounded-box bg-base-200 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-10 font-bold tabular-nums">{m.rank !== null ? <RankLabel rank={m.rank} /> : <span className="text-base-content/60">DNF</span>}</span>
            <span className={`flex-1 font-medium ${m.displayName === null ? 'italic' : ''}`}>{memberName(m)}</span>
            {m.totalMs !== null ? (
              <span className="font-semibold tabular-nums">{formatTime(m.totalMs)}</span>
            ) : (
              <span className="flex items-center gap-1 text-sm text-base-content/60">
                <Flag className="size-3.5" aria-hidden="true" /> {m.left ? 'Left' : `Solved ${m.solved} of ${party.difficulties.length}`}
              </span>
            )}
          </div>
          {(m.splits.length > 1 || m.penaltyMs > 0) && (
            <p className="pl-12 text-xs text-base-content/70 tabular-nums">
              {m.splits.length > 1 && m.splits.map((s) => `#${s.position} ${formatTime(s.elapsedMs)}`).join(' · ')}
              {m.splits.length > 1 && m.penaltyMs > 0 && ' · '}
              {m.penaltyMs > 0 && (
                <span className="text-warning">
                  {formatPenalty(m.penaltyMs)} for {m.mistakes} mistake{m.mistakes === 1 ? '' : 's'}
                  {m.hintsUsed > 0 && ` and ${m.hintsUsed} hint step${m.hintsUsed === 1 ? '' : 's'}`}
                </span>
              )}
            </p>
          )}
          <MemberActions member={m} />
        </li>
      ))}
    </ol>
  );
}

function CoopResults({ party }: { party: PartyState }) {
  const penalty = party.members.reduce((n, m) => n + m.penaltyMs, 0);
  return (
    <>
      {party.teamMs !== null ? (
        <p className="text-lg">
          Team time <span className="font-bold tabular-nums">{formatTime(party.teamMs)}</span>
          {penalty > 0 && <span className="text-sm text-warning tabular-nums"> (with {formatPenalty(penalty)} for mistakes)</span>}
        </p>
      ) : (
        <p className="text-base-content/70">The time ran out before every board was filled.</p>
      )}
      <ul className="grid gap-3" aria-label="Who placed what">
        {party.members.map((m, i) => (
          <li key={i} className="grid gap-1 rounded-box bg-base-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`flex-1 font-medium ${m.displayName === null ? 'italic' : ''}`}>{memberName(m)}</span>
              <span className="tabular-nums">
                {m.placed ?? 0} digit{m.placed === 1 ? '' : 's'}
                {m.mistakes > 0 && <span className="text-warning"> · {m.mistakes} wrong</span>}
              </span>
            </div>
            <MemberActions member={m} />
          </li>
        ))}
      </ul>
    </>
  );
}

function RankLabel({ rank }: { rank: number }) {
  if (rank > 3) return <>{rank}</>;
  const colour = ['text-yellow-500', 'text-slate-400', 'text-amber-700'][rank - 1];
  return (
    <span className="flex items-center gap-0.5" title={`${rank}${['st', 'nd', 'rd'][rank - 1]} place`}>
      <Medal className={`size-4 ${colour}`} aria-hidden="true" /> {rank}
    </span>
  );
}

/** Profile and friend request, for someone the player isn't friends with yet. */
function MemberActions({ member }: { member: PartyMember }) {
  if (member.you || member.friend || (member.playerId === null && member.profileId === null)) return null;
  return (
    <div className="pl-12">
      <PlayerActions player={member} />
    </div>
  );
}
