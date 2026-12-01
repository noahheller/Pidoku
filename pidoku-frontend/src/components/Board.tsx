import { memo, useMemo, type CSSProperties, type ReactNode } from 'react';
import { isGiven, isMistake, type GameState } from '../game/game';
import { EMPTY, findConflicts, isPeer } from '../game/rules';

/**
 * Cells to point the player at, for the tutorial (and hints): what "Explain a move" says to look
 * at. All are row-major cell indices.
 */
export interface BoardHighlight {
  /** The rows, columns and boxes the reasoning is about: shaded lightly. */
  area: number[];
  /** The cells that make the pattern: shaded strongly. */
  pattern: number[];
  /** Filled cells that rule the digit out elsewhere: ringed. */
  blockers: number[];
  /** The cell to fill in, if any: ringed and shaded. */
  target: number | null;
  /** Cells a move takes candidates out of (practice drills): ringed with a dashed line. */
  cleared?: number[];
}

type Mark = 'target' | 'pattern' | 'area' | null;

interface BoardProps {
  state: GameState;
  onSelect: (index: number) => void;
  highlight?: BoardHighlight | null;
  /** Redraws every digit in a wave from the top-left: a solve celebration (see Celebration). */
  wave?: boolean;
  /** Drawn over the board, e.g. a Celebration. */
  overlay?: ReactNode;
}

/** Between one diagonal of the write-in wave and the next. */
const WAVE_STEP_MS = 45;

export function Board({ state, onSelect, highlight = null, wave = false, overlay = null }: BoardProps) {
  const { rules, values, notes, selected } = state;
  const conflicts = useMemo(() => findConflicts(rules, values), [rules, values]);
  const marks = useMemo(() => {
    const byCell = new Map<number, Mark>();
    if (!highlight) return byCell;
    for (const i of highlight.area) byCell.set(i, 'area');
    for (const i of highlight.pattern) byCell.set(i, 'pattern');
    if (highlight.target !== null) byCell.set(highlight.target, 'target');
    return byCell;
  }, [highlight]);
  const blockers = useMemo(() => new Set(highlight?.blockers ?? []), [highlight]);
  const cleared = useMemo(() => new Set(highlight?.cleared ?? []), [highlight]);
  const selectedValue = selected === null ? EMPTY : values[selected];

  return (
    <div
      className={[
        // --hl tints highlighted cells and --hl-line draws rings. Notes mode swaps ink blue for
        // violet so it's obvious a tap will pencil a note rather than write in pen.
        state.notesMode
          ? '[--hl:var(--color-secondary)] [--hl-line:var(--color-secondary)]'
          : '[--hl:var(--color-primary)] [--hl-line:var(--color-primary)]',
        '@container relative grid aspect-square w-full min-w-0 overflow-hidden rounded-sm border-3 border-base-content bg-base-100 select-none touch-manipulation',
        'sm:w-[min(100%,560px,calc(100vh_-_9rem))] sm:min-w-[280px]',
      ].join(' ')}
      role="grid"
      aria-label="Pidoku board"
      style={{ '--size': rules.size, gridTemplateColumns: `repeat(${rules.size}, 1fr)` } as CSSProperties}
    >
      {values.map((value, i) => {
        const row = Math.floor(i / rules.size);
        const col = i % rules.size;
        const given = isGiven(state, i);
        // Red is for the player's own wrong digits: against the solution when there is one,
        // otherwise any digit of theirs breaking the rules. A given (or a right digit) caught in a
        // clash with a wrong one only gets a ring, so one mistake doesn't paint the box red.
        const error = !given && (state.puzzle.solution ? isMistake(state, i) : conflicts.has(i));
        const clash = conflicts.has(i) && !error;
        return (
          <Cell
            key={i}
            index={i}
            value={value}
            notes={notes[i]}
            given={given}
            selected={i === selected}
            peer={selected !== null && isPeer(rules, i, selected)}
            sameDigit={value !== EMPTY && value === selectedValue}
            highlightNote={selectedValue}
            error={error}
            clash={clash}
            mark={marks.get(i) ?? null}
            blocker={blockers.has(i)}
            cleared={cleared.has(i)}
            boxRight={(col + 1) % rules.boxDim === 0 && col !== rules.size - 1}
            boxBottom={(row + 1) % rules.boxDim === 0 && row !== rules.size - 1}
            lastCol={col === rules.size - 1}
            lastRow={row === rules.size - 1}
            waveDelay={wave ? (row + col) * WAVE_STEP_MS : null}
            label={`Row ${row + 1}, column ${col + 1}`}
            onSelect={onSelect}
          />
        );
      })}
      {overlay}
    </div>
  );
}

interface CellProps {
  index: number;
  value: number;
  notes: number;
  given: boolean;
  selected: boolean;
  peer: boolean;
  sameDigit: boolean;
  highlightNote: number;
  error: boolean;
  /** Clashes with a wrong digit in its row, column or box, without being wrong itself. */
  clash: boolean;
  /** Pointed at by a highlight (see BoardHighlight). */
  mark: Mark;
  blocker: boolean;
  /** A move takes candidates out of it. */
  cleared: boolean;
  boxRight: boolean;
  boxBottom: boolean;
  lastCol: boolean;
  lastRow: boolean;
  /** Set during the write-in wave: when this cell's digit redraws. */
  waveDelay: number | null;
  label: string;
  onSelect: (index: number) => void;
}

const NOTE_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

const Cell = memo(function Cell(props: CellProps) {
  const { index, value, notes, given, selected, peer, sameDigit, highlightNote, error, clash, mark, blocker, cleared, boxRight, boxBottom, lastCol, lastRow, waveDelay, label, onSelect } = props;
  // Each property is picked in one place so no two utilities fight over it.
  const background = selected
    ? 'bg-(color:--hl)/35'
    : error
      ? 'bg-error/15'
      : mark === 'target'
        ? 'bg-warning/45'
        : mark === 'pattern'
          ? 'bg-warning/30'
          : sameDigit
            ? 'bg-(color:--hl)/20'
            : mark === 'area'
              ? 'bg-warning/12'
              : peer
                ? 'bg-(color:--hl)/8'
                : 'bg-base-100';
  // One outline per cell: a highlighted target or blocker, else a clash with a wrong digit.
  const outline =
    mark === 'target'
      ? 'outline-3 -outline-offset-3 outline-warning motion-safe:animate-pulse'
      : blocker
        ? 'outline-2 -outline-offset-4 outline-info rounded-full'
        : cleared
          ? 'outline-2 -outline-offset-3 outline-dashed outline-warning'
          : clash && 'outline-2 -outline-offset-3 outline-error/60';
  // The player's own digits are in their ink: the theme's pen colour unless they picked another (--ink).
  const color = error ? 'text-error' : given ? 'text-base-content' : 'text-[color:var(--ink,var(--color-primary))]';
  const right = lastCol ? 'border-r-0' : boxRight ? 'border-r-2 border-r-base-content' : 'border-r border-r-base-300';
  const bottom = lastRow ? 'border-b-0' : boxBottom ? 'border-b-2 border-b-base-content' : 'border-b border-b-base-300';
  const classes = [
    'relative grid aspect-square cursor-pointer place-items-center p-0',
    'text-[length:calc(100cqi/var(--size)*0.55)]',
    'focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-3 focus-visible:outline-(--hl-line)',
    // Hover is a neutral grey wash drawn as an inset shadow, so it shows where the pointer is without
    // looking like a selection and without replacing the peer/same-digit tint underneath.
    !selected && 'hover:shadow-[inset_0_0_0_100vmax_color-mix(in_oklab,var(--color-base-content)_9%,transparent)]',
    // Clues are printed; digits the player writes use the handwritten font.
    given ? 'font-bold' : 'casual font-medium',
    // An outline, so it doesn't fight the hover wash (an inset shadow); focus still overrides it.
    outline,
    background,
    color,
    right,
    bottom,
  ]
    .filter(Boolean)
    .join(' ');

  const description =
    (value !== EMPTY ? `${value}${given ? ', given' : ''}${error ? ', incorrect' : ''}${clash ? ', clashes with a wrong digit' : ''}` : 'empty') +
    (mark === 'target' ? ', highlighted: fill this cell' : mark === 'pattern' ? ', highlighted' : blocker ? ', highlighted: rules the digit out' : '') +
    (cleared ? ', candidates removed here' : '');

  return (
    <button
      type="button"
      role="gridcell"
      className={classes}
      aria-label={`${label}: ${description}`}
      aria-selected={selected}
      onClick={() => onSelect(index)}
    >
      {value !== EMPTY ? (
        waveDelay !== null ? (
          <span className="inline-block motion-safe:animate-write-in" style={{ animationDelay: `${waveDelay}ms` }}>
            {value}
          </span>
        ) : (
          <span>{value}</span>
        )
      ) : notes !== 0 ? (
        <span
          className="absolute inset-[3%] grid grid-cols-3 grid-rows-3 casual text-[length:calc(100cqi/var(--size)*0.3)] font-medium leading-none text-base-content/80 sm:text-[length:calc(100cqi/var(--size)*0.27)]"
          aria-hidden="true"
        >
          {NOTE_SLOTS.map((d) => (
            <span key={d} className={d === highlightNote ? 'grid place-items-center font-black text-primary' : 'grid place-items-center'}>
              {notes & (1 << d) ? d : ''}
            </span>
          ))}
        </span>
      ) : null}
    </button>
  );
});
