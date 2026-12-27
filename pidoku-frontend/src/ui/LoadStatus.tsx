import { CircleAlert, RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Spinner } from './Spinner';

/** @param children what's loading, when "Loading…" doesn't say enough */
export function Loading({ children = 'Loading…' }: { children?: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-base-content/60" role="status">
      <Spinner size="sm" /> {children}
    </p>
  );
}

export function Failed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="alert alert-soft alert-warning flex flex-wrap">
      <CircleAlert className="size-5" aria-hidden="true" />
      <span>{message}</span>
      <button type="button" className="btn btn-plain btn-sm" onClick={onRetry}>
        <RotateCw className="size-4" aria-hidden="true" /> Retry
      </button>
    </div>
  );
}

/** The spinner while a page's data loads (see `useLoad`), or what went wrong. Nothing once it's loaded. */
export function LoadStatus({ state, onRetry }: { state: { status: string; message?: string }; onRetry: () => void }) {
  if (state.status === 'loading') return <Loading />;
  if (state.status === 'failed') return <Failed message={state.message ?? 'Something went wrong.'} onRetry={onRetry} />;
  return null;
}
