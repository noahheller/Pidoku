import { Coffee, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { KOFI_URL } from '../support';
import { Card } from '../ui/Card';

/**
 * In place of something only supporters get: what it is, and how to support Pidoku (when there's a
 * Ko-fi page).
 *
 * @param more a link to what's free instead, beside that one
 */
export function SupporterCard({ title = 'For supporters', more, children }: { title?: string; more?: ReactNode; children: ReactNode }) {
  return (
    <Card title={<><Lock className="size-5 text-secondary" aria-hidden="true" /> {title}</>}>
      <p>{children}</p>
      {(KOFI_URL !== null || more) && (
        <div className="flex flex-wrap items-center gap-2">
          {KOFI_URL !== null && (
            <Link to="/me/support" className="btn btn-secondary btn-sm">
              <Coffee className="size-4" aria-hidden="true" /> Support Pidoku
            </Link>
          )}
          {more}
        </div>
      )}
    </Card>
  );
}
