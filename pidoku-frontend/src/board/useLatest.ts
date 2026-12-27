import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * A value as of the last render, for code that runs later: a timer, an answer from the API, or an effect's
 * cleanup. Set in a layout effect, which React runs before any effect's cleanup, so a cleanup that runs because
 * the value changed already sees the new one.
 */
export function useLatest<T>(value: T): RefObject<T> {
  const latest = useRef(value);
  useLayoutEffect(() => {
    latest.current = value;
  });
  return latest;
}
