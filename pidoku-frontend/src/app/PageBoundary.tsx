import { Component, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { Failed } from '../ui/LoadStatus';
import { forgetReload, PageLoadError } from './loadPage';

/** Around the pages: one that doesn't load, or breaks, shows what went wrong and a Retry rather than a blank screen. */
export function PageBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <Boundary pathname={pathname}>{children}</Boundary>;
}

interface BoundaryProps {
  pathname: string;
  children: ReactNode;
}

interface BoundaryState {
  /** The page the error, if any, was on. */
  pathname: string;
  error: unknown;
}

/** React tells only a class about errors in what it renders. */
class Boundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { pathname: this.props.pathname, error: null };

  static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
    return { error };
  }

  /** Another page gets its own chance. */
  static getDerivedStateFromProps({ pathname }: BoundaryProps, state: BoundaryState): BoundaryState | null {
    return pathname === state.pathname ? null : { pathname, error: null };
  }

  retry = () => {
    forgetReload();
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    return (
      <main className="mx-auto grid max-w-xl gap-4 px-4 pt-12">
        <Failed message={error instanceof PageLoadError ? error.message : 'Something went wrong on this page.'} onRetry={this.retry} />
        <Link to="/" className="link link-primary">
          Go to today's puzzles
        </Link>
      </main>
    );
  }
}
