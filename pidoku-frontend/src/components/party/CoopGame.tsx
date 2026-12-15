import { CircleX, Flag, Timer } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { errorMessage, fetchCoopPuzzle, partyPuzzleDef, placeCoopDigit, type CoopPuzzle, type PartyState } from '../../api/client';
import type { PartyConnection } from '../../api/useParty';
import { useLoad } from '../../api/useLoad';
import { formatPenalty, formatTime } from '../../game/format';
import { gameReducer, isLocked, newGame, toSaved, type GameAction, type GameState } from '../../game/game';
import { msSince } from '../../game/party';
import { EMPTY, isPlayable } from '../../game/rules';
import { loadProgress, saveProgress } from '../../game/storage';
import { Board } from '../Board';
import { Controls } from '../Controls';
import { RulesHint, Shortcuts } from '../gameParts';
import { useGameKeys } from '../useGameKeys';
import { NumberPad } from '../NumberPad';
import { Failed, Loading } from '../SubPage';
import { PartyProgress } from './PartyMembers';
import { useNow } from './useNow';

/**
 * Co-op: everyone fills the same boards, one puzzle after another. Each digit goes to the server,
 * which checks it: a right one fills the cell for everybody (polls bring in the others'), a wrong
 * one stays red on this player's board only and counts as their mistake. Notes are each player's own.
 */
export function CoopGame({ party, connection, onLeave }: { party: PartyState; connection: PartyConnection; onLeave: () => void }) {
  const position = party.board?.position;
  if (position === undefined) return <Loading />;
  return <CoopPosition key={position} party={party} position={position} connection={connection} onLeave={onLeave} />;
}

function CoopPosition({ party, position, connection, onLeave }: { party: PartyState; position: number; connection: PartyConnection; onLeave: () => void }) {
  const { code } = party;
  const { state, reload } = useLoad(`coop-${code}-${position}`, (signal) => fetchCoopPuzzle(code, position, signal));
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'failed') return <Failed message={state.message} onRetry={reload} />;
  return <CoopBoard party={party} coop={state.value} connection={connection} onLeave={onLeave} />;
}

/** A digit the player just put down that goes to the server: in an open cell, not as a note. */
function placement(state: GameState, action: GameAction): { cell: number; digit: number } | null {
  if (action.type !== 'input' || state.completed) return null;
  const cell = state.selected;
  if (cell === null || isLocked(state, cell) || !isPlayable(state.rules, action.digit)) return null;
  if (action.asNote ?? state.notesMode) return null;
  // The same digit again clears the cell: nothing to send.
  if (state.values[cell] === action.digit) return null;
  return { cell, digit: action.digit };
}

function CoopBoard({ party, coop, connection, onLeave }: { party: PartyState; coop: CoopPuzzle; connection: PartyConnection; onLeave: () => void }) {
  const { code } = party;
  const [puzzle] = useState(() => partyPuzzleDef(code, coop.position, coop.puzzle));
  const [state, dispatch] = useReducer(gameReducer, puzzle, (p) => gameReducer(newGame(p, loadProgress(p.id)), { type: 'shared', values: coop.board.values }));
  const { rules, completed } = state;
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  });

  useEffect(() => {
    saveProgress(puzzle.id, toSaved(state));
  }, [puzzle.id, state]);

  // Everyone's digits, as each poll brings them.
  const shared = party.board?.position === coop.position ? party.board.values : null;
  useEffect(() => {
    if (shared) dispatch({ type: 'shared', values: shared });
  }, [shared]);

  const [sendError, setSendError] = useState<string | null>(null);
  const { refresh, offsetMs } = connection;
  const play = useCallback(
    (action: GameAction) => {
      const placed = placement(stateRef.current, action);
      dispatch(action);
      if (!placed) return;
      placeCoopDigit(code, coop.position, placed.cell, placed.digit)
        .then((result) => {
          setSendError(null);
          dispatch({ type: 'shared', values: result.board.values });
          if (result.board.completedAt !== null) refresh();
        })
        .catch((e: unknown) => {
          // Not on the shared board: take it back off this one, so it isn't mistaken for placed.
          setSendError(`${errorMessage(e)} Your ${placed.digit} wasn't placed.`);
          // (A right digit is locked against Erase, so the board is reloaded without it.)
          const current = stateRef.current;
          if (current.values[placed.cell] === placed.digit) {
            const values = current.values.map((v, i) => (i === placed.cell ? EMPTY : v));
            dispatch({ type: 'load', progress: { ...toSaved(current), values } });
          }
        });
    },
    [code, coop.position, refresh],
  );
  useGameKeys(rules, !completed, play);
  const onSelect = useCallback((index: number) => dispatch({ type: 'select', index }), []);

  const now = useNow(1000, party.status === 'running');
  const elapsed = party.startsAt ? msSince(party.startsAt, now, offsetMs) : 0;
  const mistakes = party.members.reduce((n, m) => n + m.mistakes, 0);
  const penalty = party.members.reduce((n, m) => n + m.penaltyMs, 0);

  const leave = () => {
    if (confirm('Leave this party? Your team carries on without you, and you can’t come back.')) onLeave();
  };

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-4">
        <h2 className="flex-1 text-lg font-bold">
          Puzzle {coop.position} of {coop.count}
          <span className="ml-2 badge badge-outline badge-sm font-semibold text-base-content/70">{puzzle.difficulty}</span>
        </h2>
        <div className="flex gap-4 text-base-content/70 tabular-nums" aria-live="off">
          <span className="flex items-center gap-1" title="Team time">
            <Timer className="size-4 shrink-0" aria-hidden="true" /> {formatTime(elapsed)}
          </span>
          {penalty > 0 && (
            <span className="-ml-3 text-warning" title="Penalty">
              {formatPenalty(penalty)}
              <span className="sr-only"> added for the team's mistakes</span>
            </span>
          )}
          <span className="flex items-center gap-1" title="Team mistakes">
            <CircleX className="size-4 shrink-0" aria-hidden="true" /> {mistakes}
          </span>
        </div>
      </div>
      {sendError && (
        <div role="alert" className="alert alert-soft alert-warning">
          {sendError}
        </div>
      )}
      <div className="flex flex-wrap items-start justify-center gap-6">
        <Board state={state} onSelect={onSelect} />
        <div className="grid w-full gap-4 sm:w-[min(100%,360px)]">
          <NumberPad state={state} dispatch={play} />
          <Controls state={state} dispatch={play} restart={false} />
          <PartyProgress party={party} />
          <p className="text-sm text-base-content/60">Right digits show up for everyone. Wrong ones stay on your board and add to the team's time. Your notes are yours alone.</p>
          <button type="button" className="btn btn-ghost btn-sm w-fit text-base-content/70" onClick={leave}>
            <Flag className="size-4" aria-hidden="true" /> Leave
          </button>
          <RulesHint rules={rules} />
        </div>
      </div>
      {!completed && <Shortcuts />}
    </div>
  );
}
