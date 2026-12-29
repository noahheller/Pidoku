import { DAY_MS } from './solveStats';

/** Which stretch of solves the times chart shows: how far back it goes, and a zoom within that. */

/** Days back from now, or everything. */
export const TIME_FRAMES = ['30', '90', '365', 'all'] as const;
export type TimeFrame = (typeof TIME_FRAMES)[number];

export function inFrame(finishedAt: number, frame: TimeFrame, now: Date): boolean {
  return frame === 'all' || finishedAt >= now.getTime() - Number(frame) * DAY_MS;
}

/** By when solves were finished, both ends included, so it still means the same when a filter changes which solves there are. */
export interface Zoom {
  from: number;
  to: number;
}

/** First and last solve shown, both included. */
export type Shown = [first: number, last: number];

/** A zoom shows at least this many solves. */
export const MIN_ZOOM = 2;

/** Which solves a zoom shows, going by when each was finished (oldest first). All of them without a zoom, or when a filter has left too few in it. */
export function shownBy(zoom: Zoom | null, finished: readonly number[]): Shown {
  const all: Shown = [0, finished.length - 1];
  if (!zoom) return all;
  const first = finished.findIndex((t) => t >= zoom.from);
  const last = finished.findLastIndex((t) => t <= zoom.to);
  return first === -1 || last - first + 1 < MIN_ZOOM ? all : [first, last];
}

/** The zoom that shows these solves; null when that's all of them. */
export function zoomTo([first, last]: Shown, finished: readonly number[]): Zoom | null {
  return first <= 0 && last >= finished.length - 1 ? null : { from: finished[first], to: finished[last] };
}

/** `size` solves with `around` as near the middle as the ends allow. */
function stretch(size: number, around: number, count: number): Shown {
  const first = Math.min(count - size, Math.max(0, around - Math.floor(size / 2)));
  return [first, first + size - 1];
}

/** Half as many solves, around the one picked out; without one, the latest half. */
export function zoomIn([first, last]: Shown, picked: number | null, finished: readonly number[]): Zoom | null {
  const size = Math.min(finished.length, Math.max(MIN_ZOOM, Math.ceil((last - first + 1) / 2)));
  const [from] = stretch(size, picked ?? last, finished.length);
  // Never past what was shown before.
  const start = Math.min(last - size + 1, Math.max(first, from));
  return zoomTo([start, start + size - 1], finished);
}

/** Twice as many solves, around the same middle. */
export function zoomOut([first, last]: Shown, finished: readonly number[]): Zoom | null {
  const size = Math.min(finished.length, (last - first + 1) * 2);
  return zoomTo(stretch(size, Math.ceil((first + last) / 2), finished.length), finished);
}
