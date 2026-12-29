import { Coffee } from 'lucide-react';
import { Link } from 'react-router';
import { KOFI_URL } from '../player/support';

/** "Supporters get unlimited drills", linking to Support Pidoku when there's a Ko-fi page. */
export function UnlimitedDrillsLink() {
  if (KOFI_URL === null) return null;
  return (
    <Link to="/me/support" className="link link-secondary inline-flex items-center gap-1">
      <Coffee className="size-3.5" aria-hidden="true" /> Supporters get unlimited drills
    </Link>
  );
}
