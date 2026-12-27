import { ArrowLeft, ArrowRight, BookOpen, Eye } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { GameState } from '../game/game';
import { cellsOfUnits, whereToLook, type BoardHighlight } from '../game/hints';
import { drillGame, moveHighlight } from '../game/practice';
import { rulesFor } from '../game/rules';
import { markPracticeIntroSeen } from '../game/storage';
import { lessonFor, type LessonBoard } from '../practice/lessons';
import { SubPage } from '../ui/SubPage';
import { Board } from './Board';

/**
 * `/practice/intro`: "Reading the board", before the lessons. What the notes are, what each kind of
 * shading and outline means (the same marks hints use in a game), and how to answer. It walks
 * through two lessons' worked examples, a naked pair and a hidden single.
 */

interface IntroStep {
  title: string;
  /** Classes drawing a cell marked this way, shown by the title. */
  swatch: string | null;
  body: ReactNode;
  board: { state: GameState; highlight: BoardHighlight | null } | null;
}

/** The light, middle and strong yellows and the outlines, as Board draws them. */
const SWATCH = {
  area: 'bg-warning/12',
  pattern: 'bg-warning/30',
  cleared: 'bg-base-100 outline-2 -outline-offset-3 outline-dashed outline-warning',
  target: 'bg-warning/45 outline-2 -outline-offset-3 outline-warning',
};

function introSteps(pair: LessonBoard, single: LessonBoard): IntroStep[] {
  const pairState = drillGame(pair, 'NAKED_PAIR');
  const shown = moveHighlight(pair.size, pair.step);
  const area: BoardHighlight = { area: cellsOfUnits(rulesFor(pair.size), pair.step.units), pattern: [], blockers: [], target: null };
  return [
    {
      title: 'Notes',
      swatch: null,
      body: (
        <>
          <p>The small digits in a cell are its notes: the digits that can still go there.</p>
          <p className="text-sm text-base-content/70">
            Singles are found from the digits alone, so their boards have no notes, just like a puzzle you're playing. The other techniques work on notes, so their boards come with them
            filled in, the way a careful solver would have them by then.
          </p>
        </>
      ),
      board: { state: pairState, highlight: null },
    },
    {
      title: 'Light yellow: where to look',
      swatch: SWATCH.area,
      body: (
        <>
          <p>
            A board full of notes comes with the area to look in shaded light yellow, and a line saying where: “{whereToLook(pair.step.units)}” The pattern is in there. You find it, and the
            candidates it rules out.
          </p>
          <p className="text-sm text-base-content/70">A hint in a game points you at an area the same way.</p>
        </>
      ),
      board: { state: pairState, highlight: area },
    },
    {
      title: 'Yellow: the pattern',
      swatch: SWATCH.pattern,
      body: <p>When a move is shown (a worked example, a solved board, or Show me), the cells that make its pattern are a stronger yellow. Here they're the two cells of a naked pair.</p>,
      board: { state: pairState, highlight: { ...shown, cleared: [] } },
    },
    {
      title: 'Dashed outline: candidates come out',
      swatch: SWATCH.cleared,
      body: (
        <>
          <p>A dashed outline marks each cell the move takes candidates out of.</p>
          <p className="border-l-4 border-warning/60 pl-3 text-sm">{pair.step.text}</p>
        </>
      ),
      board: { state: pairState, highlight: shown },
    },
    {
      title: 'Solid outline: the cell to fill',
      swatch: SWATCH.target,
      body: (
        <>
          <p>For a single, the cell to fill is the strongest yellow, with a solid outline. Blue circles mark the digits that keep it out of the other cells.</p>
          <p className="border-l-4 border-warning/60 pl-3 text-sm">{single.step.text}</p>
        </>
      ),
      board: { state: drillGame(single, 'HIDDEN_SINGLE_BOX'), highlight: moveHighlight(single.size, single.step) },
    },
    {
      title: 'Answering',
      swatch: null,
      body: (
        <ul className="grid list-disc gap-2 pl-5">
          <li>
            <strong>Singles:</strong> Notes are off. Tap the cell, then its digit.
          </li>
          <li>
            <strong>Everything else:</strong> Notes are on. Tap a cell, then a digit, to take that candidate out. Take out what the pattern rules out (some of it is enough), then press
            Check.
          </li>
          <li>A wrong answer is put back, so you can try again.</li>
          <li>Stuck? Hint shows you where to look, then a step closer. Show me gives you the move.</li>
          <li>The cell you tap and its row, column and box are shaded blue (violet with Notes on), as in a game.</li>
        </ul>
      ),
      board: null,
    },
  ];
}

export function PracticeIntroPage() {
  const steps = useMemo(() => introSteps(lessonFor('NAKED_PAIR')!.example, lessonFor('HIDDEN_SINGLE_BOX')!.example), []);
  const [index, setIndex] = useState(0);
  const last = index === steps.length - 1;
  const step = steps[index];

  useEffect(() => {
    if (last) markPracticeIntroSeen();
  }, [last]);

  return (
    <SubPage back={{ to: '/practice', label: 'Practice' }} icon={Eye} title="Reading the board">
      <p className="text-sm text-base-content/60 tabular-nums" aria-label={`Step ${index + 1} of ${steps.length}`}>
        {index + 1} / {steps.length}
      </p>
      <section className="grid gap-3" aria-labelledby="intro-step">
        <h2 id="intro-step" className="flex items-center gap-2 text-lg font-semibold">
          {step.swatch && <span className={`inline-block size-5 shrink-0 rounded-sm border border-base-300 ${step.swatch}`} aria-hidden="true" />}
          {step.title}
        </h2>
        {step.body}
        {step.board && (
          <div className="flex justify-center">
            <Board state={step.board.state} onSelect={() => {}} highlight={step.board.highlight} />
          </div>
        )}
      </section>
      <div className="flex flex-wrap gap-2">
        {index > 0 && (
          <button type="button" className="btn btn-plain btn-sm" onClick={() => setIndex(index - 1)}>
            <ArrowLeft className="size-4" aria-hidden="true" /> Back
          </button>
        )}
        {last ? (
          <>
            <Link to="/practice/HIDDEN_SINGLE_BOX" className="btn btn-primary btn-sm">
              <BookOpen className="size-4" aria-hidden="true" /> First lesson
            </Link>
            <Link to="/practice" className="btn btn-plain btn-sm">
              All techniques
            </Link>
          </>
        ) : (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setIndex(index + 1)} autoFocus>
            Next <ArrowRight className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </SubPage>
  );
}
