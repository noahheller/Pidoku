import type { ComponentType } from 'react';
import { useLoad } from '../api/useLoad';
import { Loading } from '../ui/LoadStatus';
import { loadPage } from './loadPage';

/** A page whose file loads when it's opened. */
export interface PageOnDemand<Props> {
  load: () => Promise<unknown>;
  /** The page, once its file has loaded. */
  loaded: () => ComponentType<Props> | null;
}

/**
 * Shows a page that loads on demand: a spinner until it's there, or the page right away if it is. One that
 * doesn't load is for the PageBoundary around it, whose Retry opens it anew.
 *
 * React's `lazy` and `Suspense` would keep the spinner up for 0.3 s, however fast the file comes.
 */
export function OnDemand<Props extends object>({ page, props }: { page: PageOnDemand<Props>; props: Props }) {
  const Page = page.loaded();
  const { state } = useLoad(Page ? null : 'page', () => loadPage(page.load));
  // oxlint-disable-next-line react/static-components -- it's the same component each time, from the page's file
  if (Page) return <Page {...props} />;
  if (state.status === 'failed') throw state.error;
  return (
    <main className="mx-auto max-w-xl px-4 pt-4">
      <Loading />
    </main>
  );
}
