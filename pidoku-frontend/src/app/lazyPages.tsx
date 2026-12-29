import { lazy, Suspense, useState, type ComponentType } from 'react';
import { Loading } from '../ui/LoadStatus';
import { loadedPractice, loadPractice, type PracticeModule } from './practiceLoader';

/** The pages that load when they're opened, rather than with the home screen. */

/** A page that's loading on demand: a spinner until it's there. */
function OnDemand({ page: Page }: { page: ComponentType }) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-xl px-4 pt-4">
          <Loading />
        </main>
      }
    >
      <Page />
    </Suspense>
  );
}

const Lab = lazy(() => import('../stats/lab/LabPage').then((m) => ({ default: m.LabPage })));

/** Only supporters have the Lab. */
export function LabPage() {
  return <OnDemand page={Lab} />;
}

const fromPractice = (name: keyof PracticeModule) => lazy(() => loadPractice().then((m) => ({ default: m[name] })));

const PRACTICE: Record<keyof PracticeModule, ComponentType> = {
  PracticePage: fromPractice('PracticePage'),
  PracticeIntroPage: fromPractice('PracticeIntroPage'),
  LessonPage: fromPractice('LessonPage'),
  DrillPage: fromPractice('DrillPage'),
  ComboPage: fromPractice('ComboPage'),
};

/**
 * A practice page: right away once practice has loaded, otherwise on demand. Which of the two is
 * picked once, when the page opens, so it isn't remounted (losing a lesson's place) when practice
 * finishes loading.
 */
function FromPractice({ name }: { name: keyof PracticeModule }) {
  const [Loaded] = useState<ComponentType | null>(() => loadedPractice()?.[name] ?? null);
  return Loaded ? <Loaded /> : <OnDemand page={PRACTICE[name]} />;
}

// A component each, rather than one route component given a name: React would keep that one, and the
// page it picked, when the player goes from one practice page to another.
export function PracticePage() {
  return <FromPractice name="PracticePage" />;
}

export function PracticeIntroPage() {
  return <FromPractice name="PracticeIntroPage" />;
}

export function LessonPage() {
  return <FromPractice name="LessonPage" />;
}

export function DrillPage() {
  return <FromPractice name="DrillPage" />;
}

export function ComboPage() {
  return <FromPractice name="ComboPage" />;
}
