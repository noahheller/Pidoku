import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';

/** The link at the top of a page, back to where it was opened from: a route, or a click handler. */
export function BackLink(props: { to: string; label: string } | { label: string; onClick: () => void }) {
  const className = 'back-link btn btn-ghost btn-sm w-fit text-primary';
  const content = (
    <>
      <ArrowLeft className="size-4 shrink-0" aria-hidden="true" /> {props.label}
    </>
  );
  return 'to' in props ? (
    <Link to={props.to} className={className}>
      {content}
    </Link>
  ) : (
    <button type="button" className={className} onClick={props.onClick}>
      {content}
    </button>
  );
}
