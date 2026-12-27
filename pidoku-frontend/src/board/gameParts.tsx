import { Lightbulb, X } from 'lucide-react';
import { useState } from 'react';
import { formatPenalty } from '../game/format';
import { hintText, type Hint } from '../game/hints';
import { HINT_STEP_PENALTY_MS } from '../game/penalties';
import { PI_DIGITS, type Rules } from '../game/rules';

/** What every game shares around its board: the hint panel, the rules line and the shortcuts. */

/** A hint, and the board it was asked for. */
export type HintView = { values: number[]; hint: Hint };

const STEP_NAMES = ['where to look', 'what to look for', 'the answer'] as const;

/** The hint being shown: its sentence, and from step 2 the technique's name with "What's this?". */
export function HintPanel({ hint, message, hintPenaltyMs, onClose }: { hint?: Hint; message?: string; hintPenaltyMs: number; onClose: () => void }) {
  const [explained, setExplained] = useState(false);
  const shown = hint ? hintText(hint) : null;
  let footer: string | null = null;
  // A move that only clears candidates comes in full in one tap, and the digit it leads to picks
  // up at step 2, so it's the first of the three.
  const clearsOnly = hint !== undefined && hint.step === 3 && hint.cell === undefined;
  if (hint) {
    // The step a tap on Hint would reveal next, as an index.
    const next = hint.step as 1 | 2;
    footer =
      hint.step < 3
        ? `Tap Hint again for ${STEP_NAMES[next]} (+${HINT_STEP_PENALTY_MS[next] / 1000}s).`
        : hint.cell === undefined
          ? 'This clears candidates; update your notes, then tap Hint again for the digit it leads to.'
          : 'Fill it in to carry on.';
  }
  return (
    <section role="status" aria-label="Hint" className="grid gap-2 rounded-box border border-warning/40 bg-warning/10 p-3 text-sm">
      <div className="flex items-start gap-1.5">
        <Lightbulb className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
        <p className="flex-1">
          {hint && <span className="font-semibold">Step {clearsOnly ? 1 : hint.step} of 3:</span>}{hint && ' '}
          {shown ? shown.text : message}
        </p>
        <button type="button" className="btn btn-ghost btn-xs btn-circle" aria-label="Close hint" onClick={onClose}>
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      {shown?.name && (
        <div className="flex flex-wrap items-center gap-2 pl-5.5">
          <span className="badge badge-sm badge-outline">{shown.name}</span>
          {shown.explanation && (
            <button type="button" className="link text-xs" aria-expanded={explained} onClick={() => setExplained((e) => !e)}>
              What's this?
            </button>
          )}
        </div>
      )}
      {explained && shown?.explanation && <p className="pl-5.5 text-base-content/80">{shown.explanation}</p>}
      {footer && (
        <p className="pl-5.5 text-xs text-base-content/60">
          {footer} Hints so far: {formatPenalty(hintPenaltyMs)} on the leaderboard.
        </p>
      )}
    </section>
  );
}

const SHORTCUTS: [keys: string[], action: string][] = [
  [['←', '→', '↑', '↓'], 'move'],
  [['1–9'], 'write'],
  [['Shift', '1–9'], 'pencil a note'],
  [['N'], 'notes mode'],
  [['⌫'], 'erase'],
  [['Ctrl', 'Z'], 'undo'],
];

export function Shortcuts() {
  return (
    <ul className="hidden flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-base-content/70 sm:flex" aria-label="Keyboard shortcuts">
      {SHORTCUTS.map(([keys, action]) => (
        <li key={action} className="flex items-center gap-1">
          {keys.map((k) => (
            <kbd key={k} className="kbd kbd-xs">
              {k}
            </kbd>
          ))}
          <span className="ml-0.5">{action}</span>
        </li>
      ))}
    </ul>
  );
}

export function RulesHint({ rules }: { rules: Rules }) {
  const repeated = rules.digits.filter((d) => rules.frequency[d] > 1);
  return (
    <p className="text-sm text-base-content/60">
      Every row, column and box holds the first {rules.size} digits of π: {PI_DIGITS.slice(0,rules.size).join(' ')}.
      {repeated.length > 0 && (
        <>
          {' '}
          <strong>{repeated.join(' and ')}</strong> appear{repeated.length === 1 ? 's' : ''} twice.
        </>
      )}
    </p>
  );
}

