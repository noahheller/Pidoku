import type { LessonText } from '../practice/lessonText';

/** The technique in plain words: the idea, bullets for its forms and how to spot it, and what π changes. */
export function LessonIntro({ text, fallback }: { text: LessonText | null; fallback: string }) {
  if (!text) return <p>{fallback}</p>;
  return (
    <>
      <p>{text.idea}</p>
      {text.sections.map((section) => (
        <div key={section.title} className="grid gap-1.5">
          <h3 className="text-sm font-semibold">{section.title}</h3>
          <ul className="grid list-disc gap-1.5 pl-5 text-sm">
            {section.points.map((point) =>
              typeof point === 'string' ? (
                <li key={point}>{point}</li>
              ) : (
                <li key={point.label}>
                  <strong>{point.label}:</strong> {point.text}
                </li>
              ),
            )}
          </ul>
        </div>
      ))}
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
