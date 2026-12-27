import type { ReactNode } from 'react';

/** A box on a page, with a title of its own if it needs one. */
export function Card({ title, tone, children }: { title?: ReactNode; tone?: 'danger'; children: ReactNode }) {
  return (
    <section className={`card border bg-base-100 shadow-sm ${tone === 'danger' ? 'border-error/30' : 'border-base-300'}`}>
      <div className="card-body gap-4 p-4 sm:p-5">
        {title && <h2 className="flex items-center gap-2 text-lg font-semibold">{title}</h2>}
        {children}
      </div>
    </section>
  );
}
