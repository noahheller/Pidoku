import type { LessonText } from '../practice/lessonText';
import { PiSays } from './PiGuide';

/** The technique in plain words: the idea (Pi says it), bullets for its forms, numbered steps to spot it, and what π changes. */
export function LessonIntro({ text, fallback }: { text: LessonText | null; fallback: string }) {
  if (!text) return <PiSays>{fallback}</PiSays>;
  return (
    <>
      <PiSays>{text.idea}</PiSays>
      {text.sections.map((section) => {
        const List = section.steps ? 'ol' : 'ul';
        return (
          <div key={section.title} className="grid gap-1.5">
            <h3 className="text-sm font-semibold">{section.title}</h3>
            <List className={`grid gap-1.5 pl-5 text-sm ${section.steps ? 'list-decimal' : 'list-disc'}`}>
              {section.points.map((point) =>
                typeof point === 'string' ? (
                  <li key={point}>{point}</li>
                ) : (
                  <li key={point.label}>
                    <strong>{point.label}:</strong> {point.text}
                  </li>
                ),
              )}
            </List>
          </div>
        );
      })}
      {text.pi && (
        <p className="flex gap-2 rounded-box bg-base-200 p-3 text-sm">
          <span className="font-bold" aria-label="With π's digits">
            π
          </span>
          <span>{text.pi}</span>
        </p>
      )}
    </>
  );
}
