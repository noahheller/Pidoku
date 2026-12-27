import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { GoogleButton } from '../components/GoogleButton';

interface SignInCardProps {
  icon: LucideIcon;
  title: string;
  /** What needs a Google account here, and why. */
  children: ReactNode;
  /** It stands in for the whole page, so its title is the page's heading. */
  wholePage?: boolean;
  onSignedIn: () => void;
}

/** Something on this page needs a Google account: what and why, with the button to sign in. */
export function SignInCard({ icon: Icon, title, children, wholePage = false, onSignedIn }: SignInCardProps) {
  return (
    <section className="card border border-base-300 bg-base-100 shadow-sm">
      <div className={`card-body items-center gap-3 text-center ${wholePage ? 'p-6' : 'p-5'}`}>
        <Icon className="size-8 text-primary" aria-hidden="true" />
        {wholePage ? <h1 className="text-xl font-bold">{title}</h1> : <h2 className="text-lg font-bold">{title}</h2>}
        <p className="text-sm text-base-content/70">{children}</p>
        <GoogleButton className="btn btn-primary" onDone={onSignedIn} />
      </div>
    </section>
  );
}
