import { BookOpen, CircleCheck, Eye, RotateCw, Target } from 'lucide-react';
import { Link, Navigate, useParams } from 'react-router';
import { useLoad } from '../api/useLoad';
import { strategyInfo } from '../game/strategies';
import { Card } from '../ui/Card';
import { ErrorText } from '../ui/ErrorText';
import { Spinner } from '../ui/Spinner';
import { SubPage } from '../ui/SubPage';
import { completeLesson } from './api';
import { DrillBoard } from './DrillBoard';
import { LessonBadge } from './LessonBadge';
import { LessonFlow, WorkedExample } from './LessonFlow';
import { LessonIntro } from './LessonIntro';
import { lessonFor, type Lesson, type LessonBoard } from './lessons';
import { lessonText } from './lessonText';
import { gradeLocally, placesDigits, techniqueNoun, type DrillAnswer } from './practice';

/** `/practice/{strategy}`: the technique's lesson. Not recorded until the last board is done. */
export function LessonPage() {
  const { strategy = '' } = useParams();
  const lesson = lessonFor(strategy);
  if (!lesson) return <Navigate to="/practice" replace />;
  const info = strategyInfo(lesson.strategy)!;

  return (
    <SubPage back={{ to: '/practice', label: 'Practice' }} icon={BookOpen} title={info.name}>
      <LessonFlow
        // So that moving to another technique starts its lesson from the top.
        key={lesson.strategy}
        intro={<LessonIntro text={lessonText(lesson.strategy)} fallback={info.explanation || info.lookFor} />}
        introLink={
          <Link to="/practice/intro" className="link link-primary inline-flex items-center gap-1.5 text-sm">
            <Eye className="size-4" aria-hidden="true" /> What the shading means
          </Link>
        }
        example={<WorkedExample board={lesson.example} strategy={lesson.strategy} lead="Here’s one, marked on the board." />}
        boards={lesson.practice.length}
        board={(index, onFinished) => <LessonTry board={lesson.practice[index]} strategy={lesson.strategy} onFinished={onFinished} />}
        done={<LessonDone lesson={lesson} name={info.name} />}
      />
    </SubPage>
  );
}

/** One board to try. Answers are checked here, against every move the engine listed for it. */
function LessonTry({ board, strategy, onFinished }: { board: LessonBoard; strategy: string; onFinished: () => void }) {
  const grade = async (answer: DrillAnswer) => {
    const verdict = gradeLocally(board.moves, board.solution, answer);
    return { verdict, move: verdict === 'CORRECT' ? board.step : undefined };
  };
  return (
    <DrillBoard
      def={board}
      strategy={strategy}
      area={board.step.units}
      hint={async () => board.step}
      // The first hint comes free: where to look. The other techniques already shade that area.
      initialHints={placesDigits(strategy) ? 1 : 0}
      grade={grade}
      reveal={async () => board.step}
      onFinished={onFinished}
    />
  );
}

/** The badge, and on to the drills once the server knows the lesson is done. */
function LessonDone({ lesson, name }: { lesson: Lesson; name: string }) {
  // The lesson itself works offline; only the record of finishing it needs the server, and the
  // drills wait for that record. Like a page's data, it's sent without being asked for, and again
  // if they retry.
  const { state: record, reload: saveAgain } = useLoad(lesson.strategy, async () => {
    await completeLesson(lesson.strategy);
    return true;
  });
  return (
    <Card title={<><CircleCheck className="size-5 text-success" aria-hidden="true" /> Lesson done</>}>
      <div className="flex items-center gap-4">
        <LessonBadge strategy={lesson.strategy} tier={lesson.tier} earned className="size-24 animate-badge-pop motion-reduce:animate-none" />
        <p>
          You earned the <strong>{name}</strong> badge. Now find {techniqueNoun(name)}s in boards from real puzzles.
        </p>
      </div>
      {record.status === 'failed' && <ErrorText>Couldn't save that you finished the lesson, so its drills are still locked. {record.message}</ErrorText>}
      <div className="flex flex-wrap gap-2">
        {record.status === 'loaded' ? (
          <Link to={`/practice/${lesson.strategy}/drill`} className="btn btn-primary btn-sm">
            <Target className="size-4" aria-hidden="true" /> Drill
          </Link>
        ) : record.status === 'loading' ? (
          <span className="btn btn-primary btn-sm btn-disabled" aria-disabled="true">
            <Spinner /> Drill
          </span>
        ) : (
          <button type="button" className="btn btn-primary btn-sm" onClick={saveAgain}>
            <RotateCw className="size-4" aria-hidden="true" /> Try again
          </button>
        )}
        <Link to="/practice" className="btn btn-plain btn-sm">
          All techniques
        </Link>
      </div>
    </Card>
  );
}
