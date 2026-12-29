import { ArrowRight } from 'lucide-react';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Board } from '../board/Board';
import { PiSays } from '../board/PiGuide';
import { Card } from '../ui/Card';
import type { LessonBoard } from './lessons';
import { drillGame, moveHighlight } from './practice';
import { useScrollToTop } from './useScrollToTop';

interface LessonFlowProps {
  /** What the technique is and how to spot it. */
  intro: ReactNode;
  /** Beside the button to the example. */
  introLink?: ReactNode;
  /** The technique at work: a {@link WorkedExample} or more. */
  example: ReactNode;
  /** How many boards there are to try. */
  boards: number;
  /** Board `index` to try. It calls `onFinished` once it's solved or given up on, which lets the player go on. */
  board: (index: number, onFinished: () => void) => ReactNode;
  /** The end. It's only put on the page then, so that's when what it does on opening (saving that the lesson is done) happens. */
  done: ReactNode;
}

/**
 * How every lesson goes, a technique's and a combo's alike: how it works, a worked example, boards to
 * try one after another, and the end.
 */
export function LessonFlow({ intro, introLink, example, boards, board, done }: LessonFlowProps) {
  // 0: how it works; 1: the worked example; 2 on: the boards to try; then the end.
  const [step, setStep] = useState(0);
  const [finished, setFinished] = useState(false);
  const steps = 2 + boards;
  const tryIndex = step - 2;
  useScrollToTop(step);

  if (step >= steps) return done;
  return (
    <>
      <p className="text-sm text-base-content/60 tabular-nums" aria-label={`Step ${step + 1} of ${steps}`}>
        {step + 1} / {steps}
      </p>
      {step === 0 && (
        <Card title="How it works">
          {intro}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setStep(1)} autoFocus>
              See one <ArrowRight className="size-4" aria-hidden="true" />
            </button>
            {introLink}
          </div>
        </Card>
      )}
      {step === 1 && (
        <section className="grid gap-3" aria-labelledby="example-title">
          <h2 id="example-title" className="text-lg font-semibold">
            An example
          </h2>
          {example}
          <button type="button" className="btn btn-primary btn-sm w-fit" onClick={() => setStep(2)} autoFocus>
            Try for yourself <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        </section>
      )}
      {tryIndex >= 0 && (
        <section className="grid gap-3" aria-labelledby="try-title">
          <h2 id="try-title" className="text-lg font-semibold">
            Your turn ({tryIndex + 1} of {boards})
          </h2>
          {/* Keyed, so that each board starts from nothing. */}
          <Fragment key={tryIndex}>{board(tryIndex, () => setFinished(true))}</Fragment>
          {finished && (
            <button
              type="button"
              className="btn btn-primary btn-sm w-fit"
              onClick={() => {
                setFinished(false);
                setStep(step + 1);
              }}
              autoFocus
            >
              {tryIndex + 1 < boards ? 'Next board' : 'Finish'} <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          )}
        </section>
      )}
    </>
  );
}

/**
 * A board with its move marked, and Pi saying why it works.
 *
 * @param lead      said before that
 * @param keepNotes show the notes even for a single (see {@link drillGame})
 */
export function WorkedExample({ board, strategy, lead, keepNotes = false }: { board: LessonBoard; strategy: string; lead?: string; keepNotes?: boolean }) {
  const state = useMemo(() => drillGame(board, strategy, keepNotes), [board, strategy, keepNotes]);
  return (
    <>
      <PiSays>
        {lead && `${lead} `}
        {board.step.text}
      </PiSays>
      <div className="flex justify-center">
        <Board state={state} onSelect={() => {}} highlight={moveHighlight(board.size, board.step)} />
      </div>
    </>
  );
}
