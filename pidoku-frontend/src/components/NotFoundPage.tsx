import { ArrowRight, SearchX } from 'lucide-react';
import { Link } from 'react-router';
import { SubPage } from '../ui/SubPage';

/**
 * Any address that isn't a page. Firebase Hosting serves it as 404.html with a 404 status (see
 * scripts/prerender.mjs), so search engines drop the address rather than index a copy of the home page.
 */
export function NotFoundPage() {
  return (
    <SubPage back={{ to: '/', label: 'Puzzles' }} icon={SearchX} title="Page not found">
      <p className="text-base-content/70">There’s no page at this address. It may have moved, or the link may be missing a part.</p>
      <Link to="/" className="btn btn-primary w-fit">
        Play today’s puzzles <ArrowRight className="size-4" aria-hidden="true" />
      </Link>
    </SubPage>
  );
}
