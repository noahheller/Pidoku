import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { BackLink } from './BackLink';

/** A page off the home screen or the You page: a back link, its title, and what it's for. */
export function SubPage({ back, icon: Icon, title, children }: { back: { to: string; label: string }; icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <main className="mx-auto grid max-w-xl gap-5 px-4 pt-4 pb-16">
      <header className="grid gap-3">
        <BackLink {...back} />
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Icon className="size-6 text-primary" aria-hidden="true" /> {title}
        </h1>
      </header>
      {children}
    </main>
  );
}
