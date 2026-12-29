import { Link } from 'react-router';
import type { ProfileVisibility } from '../player/api';
import { VISIBILITY } from '../player/visibility';

/** On the player's own profile, who else can see a part of it (after `lead`), and where to change that. */
export function VisibilityLine({ lead, visibility }: { lead: string; visibility: ProfileVisibility }) {
  const { label, Icon } = VISIBILITY[visibility];
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-base-content/60">
      <span className="flex items-center gap-1">
        <Icon className="size-4" aria-hidden="true" /> {lead} {label}
      </span>
      <Link to="/me/account" className="link link-primary">
        Change who can see it
      </Link>
    </p>
  );
}
